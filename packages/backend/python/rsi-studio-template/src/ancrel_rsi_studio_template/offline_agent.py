"""A deterministic session transport. Each operation is delivered at most once per session."""

from dataclasses import dataclass, field

from ancrel_rsi_kernel.errors import DeliveryUnknownError
from ancrel_rsi_kernel.ports.runtime import DeliveryStatus, ExecutorCapabilities, SessionBinding
from ancrel_task_runtime.errors import InvalidStateTransitionError
from ancrel_task_runtime.models import JsonObject

from .adapters.ontology import PromptOntologyAdapter, canonical, digest, synthesize


@dataclass
class Session:
    binding: SessionBinding
    operations: dict[str, str] = field(default_factory=dict)
    candidate: JsonObject | None = None
    waiting: bool = False
    interrupted: bool = False


class OfflinePromptAgentExecutor:
    def __init__(self, *, simulate_delivery_unknown: bool = False) -> None:
        self.sessions: dict[str, Session] = {}
        self.simulate_delivery_unknown = simulate_delivery_unknown

    def capabilities(self) -> ExecutorCapabilities:
        return ExecutorCapabilities(native_questions=True, interrupt=True, resume=True)

    async def start_session(self, binding: SessionBinding) -> str:
        session_id = "session-" + digest(canonical(binding.model_dump()))
        self.sessions.setdefault(session_id, Session(binding))
        return session_id

    async def attach_session(self, session_id: str) -> None:
        self.sessions[session_id].interrupted = False

    async def send_turn(self, session_id: str, operation_id: str, prompt: str) -> DeliveryStatus:
        session = self.sessions[session_id]
        if operation_id in session.operations:
            if session.operations[operation_id] != digest(prompt.encode()):
                raise ValueError("Operation already binds another turn")
            return "delivered"
        if session.interrupted:
            raise InvalidStateTransitionError("Attach the interrupted session first")
        if prompt == "question":
            session.waiting = True
        elif session.waiting:
            if prompt != "continue":
                raise ValueError("Choose continue to resume the evaluation")
            session.waiting = False
        else:
            bundle = PromptOntologyAdapter().deserialize(prompt.encode())
            session.candidate = synthesize(bundle)
        session.operations[operation_id] = digest(prompt.encode())
        return "delivery_unknown" if self.simulate_delivery_unknown else "delivered"

    async def interrupt(self, session_id: str) -> None:
        self.sessions[session_id].interrupted = True

    async def reconcile_operation(self, session_id: str, operation_id: str) -> DeliveryStatus:
        return (
            "delivered" if operation_id in self.sessions[session_id].operations else "not_delivered"
        )

    async def deliver(self, session_id: str, operation_id: str, prompt: str) -> None:
        status = await self.send_turn(session_id, operation_id, prompt)
        if status == "delivery_unknown":
            status = await self.reconcile_operation(session_id, operation_id)
        if status != "delivered":
            raise DeliveryUnknownError("Turn requires reconciliation")
