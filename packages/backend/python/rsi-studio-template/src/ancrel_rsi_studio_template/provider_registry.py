"""Loopback studio registry. Only an operator can authorize a gateway base and run model."""

import asyncio
import json
import math
import os
import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal
from uuid import uuid4

import httpx
from ancrel_rsi_evolution.model_provider import (
    ConnectionProbeResult,
    ModelCatalog,
    ModelSelection,
    ProviderConfig,
    RoleBindings,
    normalize_provider_endpoint,
    outbound_address,
)
from ancrel_rsi_evolution.ports import ModelProvider
from ancrel_rsi_evolution.providers import OfflineStubProvider, OpenAICompatibleProvider
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, SecretStr

from .preview_kernel import SCOPE
from .search_model import offline_edit

OFFLINE = "prompt-summary-offline-v1"
NO_STORE = {"Cache-Control": "no-store"}


class Write(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)
    config: ProviderConfig
    action: Literal["keep", "replace", "clear"] = "keep"
    key: SecretStr | None = None


@dataclass(frozen=True)
class Account:
    config: ProviderConfig
    key: SecretStr | None = None
    version: str = "offline"

    def resolve(self, name: str) -> SecretStr:
        if not self.key or name != self.config.id:
            raise ValueError("Missing key")
        return self.key


class PinnedGateway(httpx.AsyncHTTPTransport):
    """Check all addresses at connection time and avoid a second DNS lookup."""

    def __init__(self, base: str, allowed: frozenset[str]) -> None:
        super().__init__(trust_env=False)
        self.base, self.allowed = base, allowed

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if str(request.url) not in (self.base + "/models", self.base + "/chat/completions"):
            raise httpx.ConnectError("Unexpected path")
        try:
            address = await asyncio.to_thread(outbound_address, self.base, self.allowed)
        except (OSError, ValueError):
            raise httpx.ConnectError("Gateway unavailable") from None
        request.extensions["sni_hostname"] = request.url.host
        request.url = request.url.copy_with(host=address)
        return await super().handle_async_request(request)


class Registry:
    def __init__(self) -> None:
        base = os.getenv("PROMPT_STUDIO_GATEWAY_URL", "").rstrip("/")
        if base and not base.startswith("https://"):
            raise ValueError("Studio gateways require HTTPS")
        self.allowed = frozenset({normalize_provider_endpoint(base)}) if base else frozenset()
        self.model = os.getenv("PROMPT_STUDIO_GATEWAY_MODEL")
        self.prices = tuple(
            float(os.getenv(name, "nan"))
            for name in (
                "PROMPT_STUDIO_INPUT_USD_PER_MILLION",
                "PROMPT_STUDIO_OUTPUT_USD_PER_MILLION",
            )
        )
        self.accounts = {
            "offline": Account(
                ProviderConfig.model_validate(
                    {
                        "id": "offline",
                        "kind": "custom",
                        "bindingId": "offline",
                        "label": "Offline studio",
                        "mode": "local-daemon",
                        "secretState": "unconfigured",
                    }
                )
            ),
            "gateway": Account(
                ProviderConfig.model_validate(
                    {
                        "id": "gateway",
                        "kind": "openai-compatible",
                        "api": "chat-completions",
                        "baseUrl": base or "https://gateway.example/v1",
                        "label": "Model gateway",
                        "mode": "backend-proxy",
                        "secretState": "unconfigured",
                    }
                ),
                version=uuid4().hex,
            ),
        }

    def get(self, name: str) -> Account:
        if name not in self.accounts:
            raise HTTPException(404, "Unknown provider", headers=NO_STORE)
        return self.accounts[name]

    def prepare(self, data: Write) -> Account:
        config = data.config
        old = self.get(config.id)
        if (
            config.kind != "openai-compatible"
            or config.id != "gateway"
            or config.mode != "backend-proxy"
            or config.api != "chat-completions"
            or config.header_names
            or not config.base_url
        ):
            raise HTTPException(422, "Unsupported gateway profile", headers=NO_STORE)
        base = normalize_provider_endpoint(config.base_url)
        if base not in self.allowed and (self.allowed or base != "https://gateway.example/v1"):
            raise HTTPException(403, "Gateway not approved", headers=NO_STORE)
        key = old.key
        if data.action == "replace":
            key = data.key
            if not key or not re.fullmatch(r"[!-~]{1,4096}", key.get_secret_value()):
                raise HTTPException(422, "Invalid key", headers=NO_STORE)
        elif "key" in data.model_fields_set:
            raise HTTPException(422, "Unexpected key", headers=NO_STORE)
        elif data.action == "clear":
            key = None
        elif key and base != old.config.base_url:
            raise HTTPException(409, "Replace or clear the previous key", headers=NO_STORE)
        # Check both sides of a rotation or clear, including short credentials.
        for secret in (old.key, key):
            if secret and secret.get_secret_value() in config.label:
                raise HTTPException(422, "Key cannot appear in the public label", headers=NO_STORE)
        public = config.round_trip()
        public.pop("secretHint", None)
        public.update(baseUrl=base, secretState="unconfigured")
        if key:
            raw = key.get_secret_value()
            suffix = (
                raw[-4:] if len(raw) >= 12 and re.fullmatch("[a-zA-Z0-9]{4}", raw[-4:]) else "xxxx"
            )
            public.update(secretState="configured-masked", secretHint="..." + suffix)
        return Account(ProviderConfig.model_validate(public), key, uuid4().hex)

    def runnable(self) -> dict[str, str]:
        models = {"offline": OFFLINE}
        gateway = self.accounts["gateway"]
        if (
            self.model
            and gateway.key
            and gateway.config.base_url in self.allowed
            and all(math.isfinite(n) and n >= 0 for n in self.prices)
            and gateway.key.get_secret_value() not in self.model
        ):
            models["gateway"] = self.model
        return models

    def selection(self, bindings: RoleBindings) -> Account:
        if set(bindings.roles) != {"strategy"}:
            raise ValueError("Expected a strategy binding")
        model = bindings.roles["strategy"]
        account = self.get(model.provider_id)
        if model.model_id != self.runnable().get(model.provider_id):
            raise ValueError("Model not authorized for experiments")
        if model.params and (model.provider_id == "offline" or model.params.reasoning_effort):
            raise ValueError("Unsupported model overrides")
        return account

    def provider(self, bindings: RoleBindings, seed: int, root: Path) -> ModelProvider:
        account = self.selection(bindings)
        base = account.config.base_url
        if not base:
            return OfflineStubProvider(seed, model_name=OFFLINE, script=offline_edit)
        return OpenAICompatibleProvider(
            base_url=base,
            model_name=bindings.roles["strategy"].model_id,
            secret_provider=account,
            api_key_ref=account.config.id,
            receipt_path=root / "gateway.sqlite3",
            input_usd_per_million=self.prices[0],
            output_usd_per_million=self.prices[1],
            transport=PinnedGateway(base, self.allowed),
        )

    async def catalog(self, account: Account) -> ModelCatalog:
        base = account.config.base_url
        ids = [OFFLINE]
        if base:
            if base not in self.allowed:
                raise ValueError("malformed_url")
            headers = {}
            if account.key:
                headers["Authorization"] = "Bearer " + account.key.get_secret_value()
            async with (
                asyncio.timeout(8),
                httpx.AsyncClient(
                    transport=PinnedGateway(base, self.allowed),
                    follow_redirects=False,
                    trust_env=False,
                ) as client,
                client.stream("GET", base + "/models", headers=headers) as response,
            ):
                if response.status_code != 200:
                    code = {401: "auth", 403: "auth", 404: "not_found", 429: "rate_limit"}.get(
                        response.status_code, "protocol"
                    )
                    raise ValueError(code)
                if "application/json" not in response.headers.get("content-type", "").lower():
                    raise ValueError("protocol")
                raw = bytearray()
                async for block in response.aiter_bytes():
                    raw.extend(block)
                    if len(raw) > 1048576:
                        raise ValueError("protocol")
                payload = json.loads(raw)
                if (
                    not isinstance(payload, dict)
                    or not isinstance(payload.get("data"), list)
                    or payload.get("has_more")
                    or payload.get("next")
                ):
                    raise ValueError("protocol")
                ids = []
                for item in payload["data"]:
                    if not isinstance(item, dict) or not isinstance(name := item.get("id"), str):
                        raise ValueError("protocol")
                    if account.key and account.key.get_secret_value() in name:
                        raise ValueError("protocol")
                    ids.append(name)
        return ModelCatalog.model_validate(
            {
                "providerId": account.config.id,
                "discovery": "complete",
                "models": [
                    {
                        "id": name,
                        "label": name,
                        "providerId": account.config.id,
                        "source": "remote",
                        "capabilities": {},
                    }
                    for name in dict.fromkeys(ids)
                ],
            }
        )

    async def check(self, account: Account, probe: bool) -> JSONResponse:
        start = time.monotonic()
        code = ""
        try:
            catalog = await self.catalog(account)
        except (TimeoutError, httpx.TimeoutException):
            code = "timeout"
        except httpx.RequestError:
            code = "network"
        except (ValueError, RecursionError) as exc:
            code = (
                str(exc)
                if str(exc) in ("malformed_url", "auth", "not_found", "rate_limit")
                else "protocol"
            )
        if not code and not probe:
            return JSONResponse(catalog.round_trip(), headers=NO_STORE)
        result: dict[str, object] = {
            "scope": "catalog",
            "latencyMs": round((time.monotonic() - start) * 1000),
            "checkedAt": datetime.now(UTC).isoformat(),
        }
        if code:
            result.update(status="error", error={"code": code, "message": "Unable to load catalog"})
        else:
            result.update(
                status="ok",
                modelCount=len(catalog.models),
                auth="unverified" if account.config.base_url else "not-required",
            )
        return JSONResponse(
            ConnectionProbeResult.model_validate(result).round_trip(),
            status_code=200 if probe else 422,
            headers=NO_STORE,
        )

    def router(self, fixed: ModelProvider | None = None) -> APIRouter:
        api = APIRouter(prefix="/api/v1/providers")

        def validate(request: Request) -> None:
            if (
                request.url.hostname not in ("127.0.0.1", "::1", "localhost", "testserver")
                or request.headers.get("X-Scope", SCOPE) != SCOPE
                or request.headers.get("X-Actor", "agent") not in ("agent", "reviewer")
                or request.headers.get("sec-fetch-site", "same-origin")
                not in ("same-origin", "none")
                or request.headers.get("origin", str(request.base_url).rstrip("/"))
                != str(request.base_url).rstrip("/")
            ):
                raise HTTPException(403, "Invalid scope", headers=NO_STORE)

        @api.get("")
        async def providers(request: Request) -> JSONResponse:
            validate(request)
            return JSONResponse(
                [a.config.round_trip() for a in self.accounts.values()], headers=NO_STORE
            )

        @api.get("/strategy")
        async def strategy(request: Request) -> JSONResponse:
            validate(request)
            models = (
                {fixed.provider_id: fixed.model_name} if fixed is not None else self.runnable()
            )
            choices = [
                ModelSelection.model_validate({"providerId": pid, "modelId": mid}).round_trip()
                for pid, mid in models.items()
            ]
            return JSONResponse(
                {"locked": fixed is not None, "choices": choices}, headers=NO_STORE
            )

        @api.put("/{name}")
        async def save(name: str, data: Write, request: Request) -> JSONResponse:
            validate(request)
            if name != data.config.id:
                raise HTTPException(422, "Provider mismatch", headers=NO_STORE)
            account = self.prepare(data)
            self.accounts[name] = account
            return JSONResponse(account.config.round_trip(), headers=NO_STORE)

        @api.post("/{name}/probe")
        async def probe(name: str, request: Request) -> JSONResponse:
            validate(request)
            return await self.check(self.get(name), True)

        @api.post("/{name}/models")
        async def models(name: str, request: Request) -> JSONResponse:
            validate(request)
            return await self.check(self.get(name), False)

        @api.post("/probe")
        async def check(data: Write, request: Request) -> JSONResponse:
            validate(request)
            return await self.check(self.prepare(data), True)

        @api.post("/models")
        async def discover(data: Write, request: Request) -> JSONResponse:
            validate(request)
            return await self.check(self.prepare(data), False)

        return api
