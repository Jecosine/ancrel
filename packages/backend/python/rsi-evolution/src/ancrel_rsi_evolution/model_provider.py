"""Public wire records for provider settings. Private edits travel separately."""

import ipaddress
import re
import socket
from datetime import datetime
from typing import Annotated, Any, Literal, Self
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel

ProviderKind = Literal[
    "openai-compatible", "local-openai", "anthropic", "gemini", "acp-agent", "custom"
]
ProviderSecretState = Literal["unconfigured", "configured-masked", "inline-ephemeral"]
ExecutionMode = Literal["backend-proxy", "local-daemon", "browser-direct"]
Id = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")]
Text = Annotated[
    str,
    Field(max_length=512, pattern=r"^[^\s\x00-\x1f\x7f](?:[^\x00-\x1f\x7f]*[^\s\x00-\x1f\x7f])?$"),
]
Count = Annotated[int, Field(ge=0, le=9007199254740991)]
Positive = Annotated[int, Field(gt=0, le=9007199254740991)]
Header = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{0,63}$")]
_RESERVED = {
    "authorization",
    "cookie",
    "host",
    "proxy-authorization",
    "x-api-key",
    "x-goog-api-key",
    "content-length",
}


def normalize_provider_endpoint(url: str) -> str:
    """Normalize a validated API base. Never silently correct a pasted operation path."""
    if (
        len(url) > 2048
        or not re.fullmatch(r"https?://[^/?#@\\\s]+(?:/[^?#\\\s]*)?", url)
        or re.search(r"%(?![0-9a-fA-F]{2})|[^A-Za-z0-9._~:/\[\]!$&'()*+,;=%@-]", url)
    ):
        raise ValueError("Expected an HTTP API base")
    parts = urlsplit(url)
    if (
        not parts.hostname
        or parts.port == 0
        or re.search(r"/(?:chat/completions|responses|messages|models)/?$", parts.path)
    ):
        raise ValueError("Expected an API base, without operation suffix")
    return url.rstrip("/")


def outbound_address(url: str, allowed_bases: frozenset[str]) -> str:
    """Resolve an exact host-approved HTTPS base. Connect to the returned IP with original SNI."""
    base = normalize_provider_endpoint(url)
    if base not in allowed_bases or not base.startswith("https://"):
        raise ValueError("Unapproved gateway")
    parts = urlsplit(base)
    addresses = [
        ipaddress.ip_address(str(info[4][0]))
        for info in socket.getaddrinfo(parts.hostname, parts.port or 443, type=socket.SOCK_STREAM)
    ]
    if not addresses or any(
        not ip.is_global or ip.is_multicast or ip.is_reserved for ip in addresses
    ):
        raise ValueError("Unapproved address")
    return str(addresses[0])


class PublicRecord(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        frozen=True,
        strict=True,
        allow_inf_nan=False,
        alias_generator=to_camel,
        hide_input_in_errors=True,
    )

    @model_validator(mode="before")
    @classmethod
    def omitted_only(cls, data: object) -> object:
        if isinstance(data, dict) and None in data.values():
            raise ValueError("Omit unset fields")
        return data

    def round_trip(self) -> dict[str, Any]:
        return self.model_dump(mode="json", by_alias=True, exclude_none=True)


class ProviderConfig(PublicRecord):
    id: Id
    label: Text
    kind: ProviderKind
    mode: ExecutionMode
    base_url: str | None = None
    binding_id: Id | None = None
    api: Literal["chat-completions", "responses"] | None = None
    secret_state: ProviderSecretState
    secret_hint: Annotated[str, Field(pattern=r"^(?:sk-)?\.\.\.[A-Za-z0-9]{4}$")] | None = None
    header_names: list[Header] | None = Field(default=None, max_length=16)

    @model_validator(mode="after")
    def profile(self) -> Self:
        if self.kind in ("custom", "acp-agent"):
            if (
                self.mode == "browser-direct"
                or not self.binding_id
                or self.base_url is not None
                or self.header_names is not None
            ):
                raise ValueError("Expected a managed binding")
        else:
            if self.mode == "local-daemon" or self.binding_id or not self.base_url:
                raise ValueError("Expected HTTP settings")
            normalize_provider_endpoint(self.base_url)
        if bool(self.api) != (self.kind in ("openai-compatible", "local-openai")):
            raise ValueError("Incompatible API dialect")
        if bool(self.secret_hint) != (
            self.secret_state == "configured-masked"
        ) or self.secret_state == (
            "configured-masked" if self.mode == "browser-direct" else "inline-ephemeral"
        ):
            raise ValueError("Invalid secret projection")
        names = self.header_names or []
        if len(names) != len(set(names)) or _RESERVED.intersection(names):
            raise ValueError("Duplicate or reserved header")
        return self


class ModelCapabilities(PublicRecord):
    reasoning: bool | None = None
    tools: bool | None = None
    vision: bool | None = None
    streaming: bool | None = None
    json_output: bool | None = None
    embedding: bool | None = None


class ModelDescriptor(PublicRecord):
    id: Text
    provider_id: Id
    label: Text
    group: Text | None = None
    capabilities: ModelCapabilities
    context_window: Positive | None = None
    max_output_tokens: Positive | None = None
    source: Literal["remote", "custom", "preset"]
    deprecated: bool | None = None


class ModelCatalog(PublicRecord):
    provider_id: Id
    discovery: Literal["complete", "unsupported"]
    models: list[ModelDescriptor]

    @model_validator(mode="after")
    def discovery_state(self) -> Self:
        if self.models and self.discovery == "unsupported":
            raise ValueError("Unsupported discovery must be empty")
        return self


class InferenceParams(PublicRecord):
    temperature: float | None = Field(default=None, ge=0, le=2)
    reasoning_effort: Literal["low", "medium", "high"] | None = None
    max_output_tokens: Positive | None = None


class ModelSelection(PublicRecord):
    provider_id: Id
    model_id: Text
    params: InferenceParams | None = None


class RoleBindings(PublicRecord):
    roles: dict[Id, ModelSelection]


class ProbeError(PublicRecord):
    code: Literal[
        "auth", "not_found", "malformed_url", "cors", "rate_limit", "timeout", "network", "protocol"
    ]
    message: Text
    hint: Text | None = None


class ConnectionProbeResult(PublicRecord):
    status: Literal["idle", "testing", "ok", "error"]
    latency_ms: Count | None = None
    model_count: Count | None = None
    checked_at: str | None = None
    scope: Literal["handshake", "catalog", "inference"] | None = None
    auth: Literal["verified", "unverified", "not-required", "rejected"] | None = None
    error: ProbeError | None = None

    @field_validator("checked_at")
    @classmethod
    def timestamp(cls, value: str) -> str:
        if not re.fullmatch(
            r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)", value, re.I
        ):
            raise ValueError("Expected RFC 3339 timestamp")
        datetime.fromisoformat(value.upper())
        return value

    @model_validator(mode="after")
    def terminal(self) -> Self:
        if self.status in ("idle", "testing") and self.model_fields_set != {"status"}:
            raise ValueError("Transient status only")
        if (
            (self.status == "error") != bool(self.error)
            or self.status == "ok"
            and self.auth == "rejected"
        ):
            raise ValueError("Invalid probe outcome")
        return self
