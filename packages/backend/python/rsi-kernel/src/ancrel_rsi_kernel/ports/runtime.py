from typing import Literal, Protocol

from ancrel_task_runtime.models import Identifier, JsonObject, WireModel
from pydantic import AwareDatetime


class ExecutorCapabilities(WireModel):
    native_questions: bool
    interrupt: bool
    resume: bool


DeliveryStatus = Literal["delivered", "not_delivered", "delivery_unknown"]


class SessionBinding(WireModel):
    scope_id: Identifier
    draft_id: Identifier
    task_id: Identifier
    actor: Identifier


class AgentExecutor(Protocol):
    def capabilities(self) -> ExecutorCapabilities: ...
    async def start_session(self, binding: SessionBinding) -> str: ...
    async def attach_session(self, session_id: str) -> None: ...
    async def send_turn(
        self, session_id: str, operation_id: str, prompt: str
    ) -> DeliveryStatus: ...
    async def interrupt(self, session_id: str) -> None: ...
    async def reconcile_operation(self, session_id: str, operation_id: str) -> DeliveryStatus: ...


class HostToolGateway(Protocol):
    def issue_token(
        self,
        session_id: str,
        binding: SessionBinding,
        capabilities: list[str],
        expires_at: AwareDatetime,
    ) -> str: ...
    async def invoke(
        self, session_id: str, token: str, operation_id: str, verb: str, payload: JsonObject
    ) -> JsonObject: ...
