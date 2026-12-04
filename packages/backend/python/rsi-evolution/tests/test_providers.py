import asyncio
import logging
from pathlib import Path

import httpx
import pytest
from ancrel_rsi_evolution import (
    BudgetExhaustedError,
    ModelMessage,
    ModelProviderError,
    ModelRequest,
    ModelResponse,
    TokenUsage,
)
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.providers import OfflineStubProvider, OpenAICompatibleProvider
from ancrel_rsi_kernel.redaction import RedactionPolicy
from pydantic import SecretStr


class Secrets:
    def resolve(self, name: str) -> SecretStr:
        assert name == "gateway"
        return SecretStr("secret-literal")


def request() -> ModelRequest:
    return ModelRequest(
        operation_id="operation",
        model="configured",
        messages=(ModelMessage(role="user", content="token is private-sentinel"),),
        seed=21,
    )


def provider(
    path: Path, transport: httpx.MockTransport, *, retries: int = 1
) -> OpenAICompatibleProvider:
    return OpenAICompatibleProvider(
        base_url="https://model.test/v1",
        model_name="configured",
        secret_provider=Secrets(),
        api_key_ref="gateway",
        receipt_path=path,
        input_usd_per_million=1,
        output_usd_per_million=2,
        max_retries=retries,
        transport=transport,
        redaction=RedactionPolicy(["private-sentinel"]),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("transient", [429, 503])
async def test_retry_redaction_and_durable_receipt(
    tmp_path: Path, caplog: pytest.LogCaptureFixture, transient: int
) -> None:
    calls = []

    def serve(req: httpx.Request) -> httpx.Response:
        assert req.url.path == "/v1/chat/completions"
        assert req.headers["Authorization"] == "Bearer secret-literal"
        assert req.headers["Idempotency-Key"] == "operation"
        assert b"private-sentinel" not in req.content
        calls.append(req.content)
        if len(calls) == 1:
            return httpx.Response(transient, text="private-sentinel")
        return httpx.Response(
            200,
            json={
                "model": "configured",
                "choices": [{"message": {"content": "private-sentinel secret-literal"}}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 4},
            },
        )

    caplog.set_level(logging.DEBUG)
    path = tmp_path / "receipts"
    transport = httpx.MockTransport(serve)
    model = provider(path, transport)
    first, second = await asyncio.gather(model.generate(request()), model.generate(request()))
    assert first == second == await provider(path, transport).generate(request())
    assert len(calls) == 2 and calls[0] == calls[1]
    assert first.usage.estimated_cost_usd == 18 / 1e6
    for secret in ("private-sentinel", "secret-literal"):
        assert (
            secret not in caplog.text + first.content and secret.encode() not in path.read_bytes()
        )
    with pytest.raises(ModelProviderError):
        await model.generate(request().model_copy(update={"temperature": 1.0}))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status", "retryable"), [(401, False), (429, True), (502, True), (0, True)]
)
async def test_errors(tmp_path: Path, status: int, retryable: bool) -> None:
    calls = []

    def serve(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if not status:
            raise httpx.ReadTimeout("private-sentinel")
        return httpx.Response(status, text="private-sentinel")

    model = provider(tmp_path / "r", httpx.MockTransport(serve), retries=0)
    with pytest.raises(ModelProviderError) as caught:
        await model.generate(request())
    assert caught.value.retryable is retryable
    assert "private-sentinel" not in str(caught.value)
    if status in (502, 0):
        with pytest.raises(ModelProviderError, match="reconciliation"):
            await model.generate(request())
        assert len(calls) == 1


@pytest.mark.asyncio
async def test_offline_reproducibility() -> None:
    def make() -> OfflineStubProvider:
        return OfflineStubProvider(123, model_name="configured")

    result = await make().generate(request())
    assert result.model_dump_json() == (await make().generate(request())).model_dump_json()
    assert result.usage.prompt_tokens > 0 and result.usage.estimated_cost_usd > 0
    assert (
        result.content != (await make().generate(request().model_copy(update={"seed": 99}))).content
    )


@pytest.mark.asyncio
async def test_reconcile_billed_operation_without_resending(tmp_path: Path) -> None:
    def ambiguous(req: httpx.Request) -> httpx.Response:
        raise httpx.ReadError("response lost")

    path = tmp_path / "receipts"
    with pytest.raises(ModelProviderError):
        await provider(path, httpx.MockTransport(ambiguous)).generate(request())

    async def lookup(operation_id: str) -> ModelResponse:
        assert operation_id == "operation"
        return ModelResponse(
            content="private-sentinel",
            usage=TokenUsage(prompt_tokens=5, completion_tokens=2, estimated_cost_usd=0.000009),
            provider_model_id="configured",
            latency_ms=10,
        )

    def unexpected(req: httpx.Request) -> httpx.Response:
        pytest.fail("Recovered receipt must not submit another request")

    recovered = provider(path, httpx.MockTransport(unexpected))
    recovered.lookup_receipt = lookup
    saved = await recovered.generate(request())
    assert saved.content == "[REDACTED]"
    assert await provider(path, httpx.MockTransport(unexpected)).generate(request()) == saved
    with pytest.raises(BudgetExhaustedError):
        recovered.cap_request(request(), usage(tokens=2, cost=1))
    assert recovered.cap_request(request(), usage(tokens=100, cost=1)).max_tokens < 100
