from typing import Protocol

from ancrel_task_runtime.models import JsonObject

from ..models import CommandContext, VerbSpec


class DomainVerbPlugin(Protocol):
    @property
    def namespace(self) -> str: ...
    def describe_verbs(self) -> list[VerbSpec]: ...
    async def handle(self, verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject: ...
