"""Host-supplied secret values stay in memory. Events and receipts store sanitized data."""

from collections.abc import Iterable
from typing import Protocol

from pydantic import JsonValue

from .models import JsonObject


class StreamRedactor(Protocol):
    def feed(self, chunk: str) -> str: ...
    def finish(self) -> str: ...


class RedactionPolicy(Protocol):
    def text(self, value: str) -> str: ...
    def delta(self, value: str) -> str: ...
    def object(self, value: JsonObject) -> JsonObject: ...
    def new_stream(self) -> StreamRedactor: ...


class SecretRedactor:
    """Mask configured values and credential fields before serialization."""

    fields = frozenset(
        {
            "authorization",
            "password",
            "secret",
            "token",
            "api_key",
            "access_token",
            "refresh_token",
            "client_secret",
            "private_key",
        }
    )

    def __init__(self, secrets: Iterable[str] = ()) -> None:
        self._secrets = tuple(sorted({s for s in secrets if s}, key=len, reverse=True))

    def text(self, value: str) -> str:
        for secret in self._secrets:
            value = value.replace(secret, "[REDACTED]")
        return value

    def split_delta(self, value: str) -> tuple[str, str]:
        """Hold a possible credential prefix until the next chunk or event barrier."""
        safe = self.text(value)
        longest = 0
        for secret in self._secrets:
            for size in range(min(len(secret) - 1, len(safe)), longest, -1):
                if safe.endswith(secret[:size]):
                    longest = size
                    break
        return (safe[:-longest], safe[-longest:]) if longest else (safe, "")

    def delta(self, value: str) -> str:
        safe, pending = self.split_delta(value)
        return safe + ("[REDACTED]" if pending else "")

    def new_stream(self) -> StreamRedactor:
        return _TextStream(self)

    def _value(self, value: JsonValue) -> JsonValue:
        if isinstance(value, dict):
            return self.object(value)
        if isinstance(value, list):
            return [self._value(item) for item in value]
        return self.text(value) if isinstance(value, str) else value

    def object(self, value: JsonObject) -> JsonObject:
        return {
            self.text(key): "[REDACTED]"
            if key.casefold().replace("-", "_") in self.fields
            else self._value(item)
            for key, item in value.items()
        }


class _TextStream:
    def __init__(self, policy: SecretRedactor) -> None:
        self._policy = policy
        self._pending = ""

    def feed(self, chunk: str) -> str:
        safe, self._pending = self._policy.split_delta(self._pending + chunk)
        return safe

    def finish(self) -> str:
        tail = "[REDACTED]" if self._pending else ""
        self._pending = ""
        return tail
