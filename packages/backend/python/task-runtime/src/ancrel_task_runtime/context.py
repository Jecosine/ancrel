"""Executor-facing commands bound to one specific claim."""

from .deltas import DeltaCoalescer
from .errors import StaleFenceError
from .models import (
    EventKind,
    InterventionRecord,
    JsonObject,
    OpenInterventionRequest,
    RunLease,
    RunOutcome,
    TaskEvent,
    TransitionCommand,
)
from .ports import RunContextProtocol
from .sqlite_store import SQLiteTaskStore


class TaskCancelledError(Exception):
    """The current owner should stop work and acknowledge cancellation."""


class RunContext(RunContextProtocol):
    def __init__(self, store: SQLiteTaskStore, lease: RunLease) -> None:
        self._store = store
        self._lease = lease
        self._trace = store.get_task_head(lease.task_id).trace_id
        self._payload = store.get_task_input(lease.task_id)
        self._deltas = DeltaCoalescer(self._append_delta)
        self._stream = store.redactor.new_stream()

    @property
    def lease(self) -> RunLease:
        return self._lease

    @property
    def payload(self) -> JsonObject:
        return self._payload

    @property
    def checkpoint_ref(self) -> str | None:
        return self._store.get_run(self.lease.run_id).checkpoint_ref

    def assert_fence(self) -> None:
        self._store.assert_fence(self.lease)

    def check_cancelled(self) -> None:
        if self._store.assert_fence(self.lease).status == "cancelling":
            raise TaskCancelledError("Cancellation requested")

    def _append(
        self,
        kind: EventKind,
        payload: JsonObject,
        dedup_key: str | None = None,
        checkpoint: str | None = None,
    ) -> TaskEvent:
        cmd = TransitionCommand(
            **self.lease.model_dump(),
            type=kind,
            payload=payload,
            correlation_id=self._trace,
            dedup_key=dedup_key,
            checkpoint_ref=checkpoint,
        )
        return self._store.append_event_and_transition(cmd)

    def emit(self, kind: EventKind, payload: JsonObject, dedup_key: str | None = None) -> TaskEvent:
        self._barrier()
        return self._append(kind, payload, dedup_key)

    def _append_delta(self, text: str) -> None:
        self._append("delta", {"text": text})

    def emit_text(self, text: str) -> None:
        self._deltas.push(self._stream.feed(text))

    def _barrier(self) -> None:
        self._deltas.push(self._stream.finish())
        self._deltas.flush()

    def save_checkpoint(self, checkpoint_ref: str) -> None:
        self._barrier()
        self._append("progress", {"checkpoint_ref": checkpoint_ref}, checkpoint=checkpoint_ref)

    def open_intervention(self, req: OpenInterventionRequest) -> InterventionRecord:
        if (req.run_id, req.task_id, req.lease_owner, req.fence) != (
            self.lease.run_id,
            self.lease.task_id,
            self.lease.lease_owner,
            self.lease.fence,
        ):
            raise StaleFenceError("Intervention belongs to another claim")
        self._barrier()
        return self._store.open_intervention(req)

    def finalize(self, outcome: RunOutcome) -> TaskEvent:
        self._barrier()
        return self._store.finalize_run(self.lease, outcome, self._trace)

    finalize_in_tx = finalize

    def close(self) -> None:
        self._deltas.discard()
