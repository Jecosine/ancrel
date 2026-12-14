"""Storage mutations check the lease fence inside their write transaction."""

from collections.abc import AsyncIterator, Sequence
from datetime import datetime
from typing import Protocol

from .models import (
    CreateTaskRequest,
    EventKind,
    IdempotencyContext,
    InterventionRecord,
    JsonObject,
    OpenInterventionRequest,
    RespondInterventionRequest,
    RunLease,
    RunOutcome,
    RunRecord,
    TaskEvent,
    TaskReceipt,
    TaskRecord,
    TransitionCommand,
)


class TaskStore(Protocol):
    def migrate(self) -> None: ...
    def create_task(
        self, req: CreateTaskRequest, idempotency: IdempotencyContext | None = None
    ) -> TaskReceipt: ...
    def get_task_input(self, task_id: str) -> JsonObject:
        """Return the immutable input bound to the task's input_digest."""
        ...

    def claim_next_run(
        self, owner_id: str, lease_seconds: int, task_types: Sequence[str] | None = None
    ) -> RunRecord | None: ...
    def renew_lease(self, run_id: str, owner_id: str, fence: int, lease_seconds: int) -> bool: ...
    def recover_expired_leases(self, now: datetime) -> list[RunRecord]: ...
    def append_event_and_transition(self, cmd: TransitionCommand) -> TaskEvent:
        """Commit state, cursor and optional idempotency receipt atomically."""
        ...

    def open_intervention(self, req: OpenInterventionRequest) -> InterventionRecord: ...
    def respond_intervention(self, req: RespondInterventionRequest) -> InterventionRecord: ...


class EventLog(Protocol):
    def list_events(
        self, task_id: str, after_seq: int = 0, limit: int = 200
    ) -> list[TaskEvent]: ...
    def get_task_head(self, task_id: str) -> TaskRecord: ...


class EventNotifier(Protocol):
    async def publish(self, task_id: str, seq: int) -> None: ...
    def subscribe(self, task_id: str) -> AsyncIterator[int]:
        """Yield advisory wakeups. Readers always resume from the durable log."""
        ...


class RunContextProtocol(Protocol):
    @property
    def lease(self) -> RunLease: ...
    @property
    def payload(self) -> JsonObject: ...
    def assert_fence(self) -> None: ...
    def check_cancelled(self) -> None: ...
    def emit(
        self, kind: EventKind, payload: JsonObject, dedup_key: str | None = None
    ) -> TaskEvent: ...
    def save_checkpoint(self, checkpoint_ref: str) -> None: ...
    def finalize(self, outcome: RunOutcome) -> TaskEvent: ...


class TaskExecutor(Protocol):
    @property
    def task_type(self) -> str: ...
    async def execute(self, ctx: RunContextProtocol) -> RunOutcome: ...
