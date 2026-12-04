"""HTTP and offline model providers with content-bound operation receipts."""

import asyncio
import hashlib
import json
import random
import sqlite3
import time
from collections.abc import Awaitable, Callable
from contextlib import closing
from pathlib import Path

import httpx
from ancrel_rsi_kernel.ports import SecretProvider
from ancrel_rsi_kernel.redaction import RedactionPolicy
from ancrel_task_runtime.models import JsonObject
from pydantic import TypeAdapter

from .errors import BudgetExhaustedError, ModelProviderError
from .models import BudgetUsage, ModelRequest, ModelResponse, TokenUsage


def _digest(request: ModelRequest) -> str:
    material = json.dumps(request.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(material.encode()).hexdigest()


def _cap(
    request: ModelRequest, ceiling: BudgetUsage, prompt: int, prices: tuple[float, float]
) -> ModelRequest:
    available = min(request.max_tokens, ceiling.consumed_llm_tokens - prompt)
    money = ceiling.consumed_cost_usd * 1e6 - prompt * prices[0]
    if prices[1] > 0:
        available = min(available, int(money // prices[1]))
    if money < 0 or available < 1:
        raise BudgetExhaustedError("Prompt exceeds its token or cost reservation")
    return request.model_copy(update={"max_tokens": available})


class OfflineStubProvider:
    provider_id = "offline"
    supports_deterministic_seed = True

    def __init__(
        self,
        seed: int = 0,
        *,
        model_name: str = "offline-v1",
        script: Callable[[ModelRequest, random.Random], JsonObject] | None = None,
    ) -> None:
        self.seed = seed
        self.model_name = model_name
        self.script = script
        self._cache: dict[str, tuple[str, ModelResponse]] = {}

    def cap_request(self, request: ModelRequest, ceiling: BudgetUsage) -> ModelRequest:
        prompt = sum(4 + (len(m.content.encode()) + 3) // 4 for m in request.messages)
        return _cap(request, ceiling, prompt, (1.0, 2.0))

    async def generate(self, request: ModelRequest) -> ModelResponse:
        fingerprint = _digest(request)
        if request.model != self.model_name:
            raise ModelProviderError("Requested model differs from configured model")
        if request.operation_id in self._cache:
            previous, response = self._cache[request.operation_id]
            if previous != fingerprint:
                raise ModelProviderError("Operation identity already bound")
            return response.model_copy(deep=True)
        # Arm and operation names are bookkeeping, not sources of random advantage.
        material = request.model_dump(mode="json", exclude={"operation_id"})
        rng = random.Random(f"{self.seed}/" + json.dumps(material, sort_keys=True))
        parsed: JsonObject = (
            self.script(request, rng)
            if self.script
            else {
                "rationale": "Seeded variation",
                "full_payload": {"variant": rng.randrange(1000000)},
            }
        )
        content = json.dumps(parsed, sort_keys=True, separators=(",", ":"))
        tokens = (len(content.encode()) + 3) // 4
        if tokens > request.max_tokens:
            raise ModelProviderError("Offline response exceeds completion ceiling")
        prompt = sum(4 + (len(m.content.encode()) + 3) // 4 for m in request.messages)
        response = ModelResponse(
            content=content,
            parsed_json=parsed,
            provider_model_id=self.model_name,
            latency_ms=0,
            usage=TokenUsage(
                prompt_tokens=prompt,
                completion_tokens=tokens,
                estimated_cost_usd=(prompt + 2 * tokens) / 1000000,
            ),
        )
        self._cache[request.operation_id] = fingerprint, response.model_copy(deep=True)
        return response


class OpenAICompatibleProvider:
    provider_id = "openai-compatible"
    supports_deterministic_seed = True

    def __init__(
        self,
        *,
        base_url: str,
        model_name: str,
        secret_provider: SecretProvider,
        api_key_ref: str,
        receipt_path: Path,
        input_usd_per_million: float,
        output_usd_per_million: float,
        timeout: float = 30,
        max_retries: int = 2,
        redaction: RedactionPolicy | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        lookup_receipt: Callable[[str], Awaitable[ModelResponse | None]] | None = None,
    ) -> None:
        url = httpx.URL(base_url)
        if (
            url.scheme not in ("http", "https")
            or not url.host
            or url.userinfo
            or url.query
            or url.fragment
        ):
            raise ValueError("Expected a credential-free HTTP base URL")
        if min(input_usd_per_million, output_usd_per_million, max_retries) < 0 or timeout <= 0:
            raise ValueError("Invalid price or retry settings")
        self.base_url = base_url.rstrip("/")
        self.model_name = model_name
        self.secrets = secret_provider
        self.api_key_ref = api_key_ref
        self.path = receipt_path
        self.prices = input_usd_per_million, output_usd_per_million
        self.timeout = timeout
        self.retries = max_retries
        self.redaction = redaction or RedactionPolicy()
        self.transport = transport
        self.lookup_receipt = lookup_receipt
        self._lock = asyncio.Lock()
        with closing(sqlite3.connect(self.path)) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS model_receipts "
                "(id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, response TEXT)"
            )

    def cap_request(self, request: ModelRequest, ceiling: BudgetUsage) -> ModelRequest:
        # Bound a plain chat prompt by UTF-8 bytes plus per-message framing.
        # Structured options may inject unknown numbers of tokens on a remote gateway.
        if request.provider_options or request.response_schema:
            raise ModelProviderError("Metered generation requires plain chat messages")
        prompt = 16 + sum(16 + len(m.content.encode()) for m in request.messages)
        return _cap(request, ceiling, prompt, self.prices)

    async def generate(self, request: ModelRequest) -> ModelResponse:
        if request.model != self.model_name:
            raise ModelProviderError("Requested model differs from configured model")
        async with self._lock:
            fingerprint = self.base_url + "/" + _digest(request)
            with closing(sqlite3.connect(self.path)) as db, db:
                inserted = db.execute(
                    "INSERT OR IGNORE INTO model_receipts VALUES (?, ?, NULL)",
                    (request.operation_id, fingerprint),
                ).rowcount
                if not inserted:
                    previous, saved = db.execute(
                        "SELECT fingerprint, response FROM model_receipts WHERE id=?",
                        (request.operation_id,),
                    ).fetchone()
                    if previous != fingerprint:
                        raise ModelProviderError("Operation identity already bound")
                    if saved:
                        return ModelResponse.model_validate_json(saved)
                    if saved == "":
                        # An unsent request or an explicit rejection can be retried.
                        db.execute(
                            "UPDATE model_receipts SET response=NULL WHERE id=?",
                            (request.operation_id,),
                        )
                        inserted = 1
            try:
                key = self.secrets.resolve(self.api_key_ref).get_secret_value()
            except Exception:
                key = ""
            if not key:
                if inserted:
                    self._release(request.operation_id)
                raise ModelProviderError("Model credential unavailable")
            policy = RedactionPolicy((*self.redaction.secrets, key))
            if not inserted:
                # A dead writer may already have paid. Only query a receipt, never re-submit.
                if self.lookup_receipt:
                    try:
                        receipt = await self.lookup_receipt(request.operation_id)
                    except Exception:
                        raise ModelProviderError(
                            "Receipt lookup unavailable", retryable=True
                        ) from None
                    if receipt is not None:
                        receipt = receipt.model_copy(
                            update={
                                "content": policy.text(receipt.content),
                                "parsed_json": policy.object(receipt.parsed_json)
                                if receipt.parsed_json is not None
                                else None,
                                "provider_model_id": policy.text(receipt.provider_model_id),
                            }
                        )
                        self._save(request.operation_id, receipt)
                        return receipt
                raise ModelProviderError("Pending delivery requires receipt reconciliation")
            messages = [
                {"role": m.role, "content": policy.text(m.content)} for m in request.messages
            ]
            body = {
                **request.provider_options,
                "model": self.model_name,
                "messages": messages,
                "temperature": request.temperature,
                "max_tokens": request.max_tokens,
                "n": 1,
                "stream": False,
            }
            if request.seed is not None:
                body["seed"] = request.seed
            if request.response_schema:
                body["response_format"] = {
                    "type": "json_schema",
                    "json_schema": {"name": "mutation", "schema": request.response_schema},
                }
            headers = {"Authorization": "Bearer " + key, "Idempotency-Key": request.operation_id}
            start = time.monotonic()
            async with httpx.AsyncClient(
                transport=self.transport, timeout=self.timeout, trust_env=False
            ) as client:
                for attempt in range(self.retries + 1):
                    try:
                        raw = await client.post(
                            self.base_url + "/chat/completions", json=body, headers=headers
                        )
                    except httpx.RequestError:
                        raise ModelProviderError(
                            "Model delivery uncertain", retryable=True
                        ) from None
                    if raw.status_code == 200:
                        break
                    retryable = raw.status_code == 429 or 500 <= raw.status_code < 600
                    if not retryable or attempt == self.retries:
                        if raw.status_code == 429 or not retryable:
                            self._release(request.operation_id)
                        # Never persist arbitrary upstream bodies, paths or headers.
                        message = policy.text(f"Model service returned HTTP {raw.status_code}")
                        raise ModelProviderError(message, retryable=retryable)
                    await asyncio.sleep(min(0.1 * 2**attempt, 2))
            try:
                data = raw.json()
                text = policy.text(data["choices"][0]["message"]["content"])
                try:
                    parsed = TypeAdapter(JsonObject).validate_json(text)
                except ValueError:
                    parsed = None
                stats = data["usage"]
                prompt, completion = stats["prompt_tokens"], stats["completion_tokens"]
                response = ModelResponse(
                    content=text,
                    parsed_json=parsed,
                    provider_model_id=policy.text(data["model"]),
                    latency_ms=int((time.monotonic() - start) * 1000),
                    usage=TokenUsage(
                        prompt_tokens=prompt,
                        completion_tokens=completion,
                        estimated_cost_usd=(prompt * self.prices[0] + completion * self.prices[1])
                        / 1e6,
                    ),
                )
            except (IndexError, KeyError, TypeError, ValueError):
                raise ModelProviderError("Invalid model receipt") from None
            self._save(request.operation_id, response)
            return response

    def _save(self, operation_id: str, response: ModelResponse) -> None:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "UPDATE model_receipts SET response=? WHERE id=?",
                (response.model_dump_json(), operation_id),
            )

    def _release(self, operation_id: str) -> None:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "UPDATE model_receipts SET response='' WHERE id=? AND response IS NULL",
                (operation_id,),
            )
