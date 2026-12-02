from typing import Protocol

from pydantic import SecretStr


class SecretProvider(Protocol):
    def resolve(self, name: str) -> SecretStr: ...


class Redactor(Protocol):
    """One instance per stream. Buffer partial matches across chunk boundaries."""

    def feed(self, chunk: str) -> str: ...
    def finish(self) -> str: ...
