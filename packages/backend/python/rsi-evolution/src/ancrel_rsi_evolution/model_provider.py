"""Public wire records for provider settings. Private edits travel separately."""

import ipaddress
import re
import socket
from datetime import datetime
from typing import Annotated, Any, Literal, Self
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel

ProviderKind = Literal[
    "openai-compatible", "local-openai", "anthropic", "gemini", "acp-agent", "custom"
]
ProviderSecretState = Literal["unconfigured", "configured-masked", "inline-ephemeral"]
ExecutionMode = Literal["backend-proxy", "local-daemon", "browser-direct"]
Id = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")]
Text = Annotated[
    str,
    Field(
        max_length=512,
        pattern=r"^[^\s\x00-\x1f\x7f-\x9f\ufeff](?:[^\x00-\x1f\x7f-\x9f\ufeff]*[^\s\x00-\x1f\x7f-\x9f\ufeff])?$",
    ),
]


def _json_integer(value: object) -> object:
    """JSON Schema integers include integral JSON numbers such as 1.0."""
    return int(value) if isinstance(value, float) and value.is_integer() else value


Count = Annotated[int, BeforeValidator(_json_integer), Field(ge=0, le=9007199254740991)]
Positive = Annotated[int, BeforeValidator(_json_integer), Field(gt=0, le=9007199254740991)]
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


_LOCAL = r"(?:localhost|127\.0\.0\.1|\[::1\])"
_DNS = r"(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]"
_OCTET = r"(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])"
_IPV4 = rf"(?:{_OCTET}\.){{3}}{_OCTET}"
_PATH = r"(?:/(?:[A-Za-z0-9._~:!$&'()*+,;=/-]|%[0-9A-Fa-f]{2})*)?"
_ENDPOINT = re.compile(
    rf"(?:https?://{_LOCAL}|https://(?:{_DNS}|{_IPV4}))(?::[1-9][0-9]{{0,4}})?{_PATH}"
)


def normalize_provider_endpoint(url: str) -> str:
    """Inspect raw segments before a URL parser can remove them."""
    if len(url) > 2048 or not _ENDPOINT.fullmatch(url):
        raise ValueError("Expected HTTPS or a local HTTP API base")
    parts = urlsplit(url)
    if (
        parts.port == 0  # Accessing port also checks the upper bound.
        or re.search(r"/(?:\.|%2[eE]){1,2}(?:/|$)", parts.path)
        or re.search(r"/(?:chat/completions|responses|messages|models)/*$", parts.path)
    ):
        raise ValueError("Expected an API base, without dot segments or operation suffix")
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
            r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
            r"(?:\.[0-9]+)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])",
            value,
        ):
            raise ValueError("Expected RFC 3339 timestamp")
        datetime.fromisoformat(value)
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
