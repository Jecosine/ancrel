"""Volatile, single-process demonstration runtime for the pre-integration profile."""

import asyncio
from collections.abc import AsyncIterator, Sequence
from datetime import datetime, timedelta
from uuid import uuid4

from ancrel_rsi_kernel.storage import now as utcnow
from ancrel_task_runtime.errors import (
    IdempotencyMismatchError,
    InterventionExpiredError,
    InvalidStateTransitionError,
    StaleFenceError,
    TaskNotFoundError,
)
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    EventKind,
    IdempotencyContext,
    InterventionRecord,
    JsonObject,
    OpenInterventionRequest,
    RespondInterventionRequest,
    RunRecord,
    TaskEvent,
    TaskReceipt,
    TaskRecord,
    TaskStatus,
    TransitionCommand,
)

from .adapters.ontology import canonical, digest
from .clock import Clock, utc_clock


def uid(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex}"


class PreviewRuntime:
    def __init__(self, *, clock: Clock = utcnow) -> None:
        self.clock = utc_clock(clock)
        self.heads: dict[str, TaskRecord] = {}
        self.inputs: dict[str, JsonObject] = {}
        self.events: dict[str, list[TaskEvent]] = {}
        self.runs: dict[str, RunRecord] = {}
        self.questions: dict[str, InterventionRecord] = {}
        self.receipts: dict[tuple[str, str, str], tuple[str, TaskReceipt]] = {}
        self.listeners: dict[str, set[asyncio.Queue[int]]] = {}

    def migrate(self) -> None:
        pass

    def get_task_head(self, task_id: str) -> TaskRecord:
        if task_id not in self.heads:
            raise TaskNotFoundError("Unknown task")
        return self.heads[task_id]

    def get_task_input(self, task_id: str) -> JsonObject:
        return self.inputs[task_id].copy()

    def list_events(self, task_id: str, after_seq: int = 0, limit: int = 200) -> list[TaskEvent]:
        self.get_task_head(task_id)
        return self.events[task_id][after_seq : after_seq + limit]

    def _event(
        self, task_id: str, kind: EventKind, status: TaskStatus, payload: JsonObject
    ) -> TaskEvent:
        head = self.heads[task_id]
        event = TaskEvent(
            task_id=task_id,
            run_id=head.active_run_id,
            seq=head.last_event_seq + 1,
            type=kind,
            payload=payload,
            dedup_key=None,
            correlation_id=head.trace_id,
            created_at=self.clock(),
        )
        self.events[task_id].append(event)
        self.heads[task_id] = head.model_copy(
            update={
                "status": status,
                "last_event_seq": event.seq,
                "updated_at": event.created_at,
                "active_run_id": None if kind == "terminal" else head.active_run_id,
            }
        )
        return event

    def create_task(
        self, req: CreateTaskRequest, idempotency: IdempotencyContext | None = None
    ) -> TaskReceipt:
        if idempotency:
            key = (idempotency.scope_id, idempotency.endpoint, idempotency.idempotency_key)
            if key in self.receipts:
                stored, receipt = self.receipts[key]
                if stored != idempotency.request_digest:
                    raise IdempotencyMismatchError("Key binds another request")
                return receipt
        task_id = uid("task")
        now = self.clock()
        self.heads[task_id] = TaskRecord(
            task_id=task_id,
            scope_id=req.scope_id,
            task_type=req.task_type,
            status="queued",
            active_run_id=None,
            last_event_seq=0,
            input_digest=digest(canonical(req.payload)),
            trace_id=req.trace_id,
            created_by=req.created_by,
            created_at=now,
            updated_at=now,
        )
        self.inputs[task_id] = req.payload
        self.events[task_id] = []
        self._event(task_id, "state_changed", "queued", {"status": "queued"})
        receipt = TaskReceipt(
            task_id=task_id,
            scope_id=req.scope_id,
            run_id=None,
            state="queued",
            idempotency_key=idempotency.idempotency_key if idempotency else None,
            result_digest=None,
        )
        if idempotency:
            self.receipts[key] = (idempotency.request_digest, receipt)
        return receipt

    def claim_next_run(
        self, owner_id: str, lease_seconds: int, task_types: Sequence[str] | None = None
    ) -> RunRecord | None:
        for head in self.heads.values():
            if head.status != "queued" or (task_types and head.task_type not in task_types):
                continue
            attempt = 1 + sum(r.task_id == head.task_id for r in self.runs.values())
            run = RunRecord(
                run_id=uid("run"),
                task_id=head.task_id,
                attempt=attempt,
                status="running",
                lease_owner=owner_id,
                fence=attempt,
                lease_expires_at=self.clock() + timedelta(seconds=lease_seconds),
                checkpoint_ref=None,
                error=None,
            )
            self.runs[run.run_id] = run
            self.heads[head.task_id] = head.model_copy(update={"active_run_id": run.run_id})
            self._event(head.task_id, "state_changed", "running", {"status": "running"})
            return run
        return None

    def _live(self, run_id: str, owner: str, fence: int, task_id: str) -> RunRecord:
        run = self.runs[run_id]
        if (
            self.heads[task_id].active_run_id != run_id
            or run.lease_owner != owner
            or run.fence != fence
            or not run.lease_expires_at
            or run.lease_expires_at <= self.clock()
        ):
            raise StaleFenceError("Inactive run lease")
        return run

    def renew_lease(self, run_id: str, owner_id: str, fence: int, lease_seconds: int) -> bool:
        try:
            run = self._live(run_id, owner_id, fence, self.runs[run_id].task_id)
        except (StaleFenceError, KeyError):
            return False
        self.runs[run_id] = run.model_copy(
            update={"lease_expires_at": self.clock() + timedelta(seconds=lease_seconds)}
        )
        return True

    def recover_expired_leases(self, now: datetime) -> list[RunRecord]:
        recovered = []
        for head in self.heads.values():
            if head.active_run_id:
                run = self.runs[head.active_run_id]
                if run.lease_expires_at and run.lease_expires_at <= now:
                    self.heads[head.task_id] = head.model_copy(update={"active_run_id": None})
                    self._event(head.task_id, "state_changed", "queued", {"status": "queued"})
                    recovered.append(run)
        return recovered

    def append_event_and_transition(self, cmd: TransitionCommand) -> TaskEvent:
        self._live(cmd.run_id, cmd.lease_owner, cmd.fence, cmd.task_id)
        return self._event(
            cmd.task_id, cmd.type, cmd.status or self.heads[cmd.task_id].status, cmd.payload
        )

    def open_intervention(self, req: OpenInterventionRequest) -> InterventionRecord:
        self._live(req.run_id, req.lease_owner, req.fence, req.task_id)
        question = InterventionRecord(
            intervention_id=uid("question"),
            status="pending",
            **req.model_dump(exclude={"lease_owner", "correlation_id"}),
        )
        self.questions[question.intervention_id] = question
        self._event(
            req.task_id,
            "intervention_opened",
            "waiting_input",
            {"intervention_id": question.intervention_id, "prompt": question.prompt},
        )
        return question

    def respond_intervention(self, req: RespondInterventionRequest) -> InterventionRecord:
        question = self.questions[req.intervention_id]
        if question.deadline_at <= self.clock():
            raise InterventionExpiredError("Question expired")
        if (
            question.status != "pending"
            or question.target_revision != req.target_revision
            or self.heads[question.task_id].active_run_id != question.run_id
        ):
            raise InvalidStateTransitionError("Question is no longer current")
        answered = question.model_copy(
            update={"status": "answered", "response": req.response, "responded_by": req.actor}
        )
        self.questions[req.intervention_id] = answered
        self._event(
            question.task_id,
            "intervention_resolved",
            "running",
            {"intervention_id": req.intervention_id, "response": req.response},
        )
        return answered

    async def publish(self, task_id: str, seq: int) -> None:
        for queue in self.listeners.get(task_id, set()):
            if queue.empty():
                queue.put_nowait(seq)

    async def subscribe(self, task_id: str) -> AsyncIterator[int]:
        queue: asyncio.Queue[int] = asyncio.Queue(maxsize=1)
        listeners = self.listeners.setdefault(task_id, set())
        listeners.add(queue)
        try:
            while True:
                yield await queue.get()
        finally:
            listeners.discard(queue)
