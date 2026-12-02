"""Durable task state and replay log. Open one store per process, after fork."""

import asyncio
import hashlib
import json
import sqlite3
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Lock
from uuid import uuid4

from pydantic import BaseModel, TypeAdapter

from ._schema import SCHEMA
from .errors import (
    IdempotencyMismatchError,
    InterventionExpiredError,
    InvalidStateTransitionError,
    StaleFenceError,
    TaskNotFoundError,
)
from .models import (
    CreateTaskRequest,
    EventKind,
    IdempotencyContext,
    IdempotencyRecord,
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
    TaskStatus,
    TransitionCommand,
)
from .notifier import InProcessEventNotifier, bind_publisher
from .ports import EventLog, EventNotifier, TaskStore
from .redaction import RedactionPolicy, SecretRedactor

TERMINAL = frozenset({"succeeded", "failed", "cancelled"})
_OBJECT = TypeAdapter(JsonObject)
_TASK_COLUMNS = """task_id, scope_id, task_type, status, active_run_id, last_event_seq,
                   input_digest, trace_id, created_by, created_at, updated_at"""


def utcnow() -> datetime:
    return datetime.now(UTC)


def stamp(value: datetime) -> str:
    if value.utcoffset() is None:
        raise ValueError("A timezone-aware timestamp is required")
    return value.astimezone(UTC).isoformat(timespec="microseconds")


def digest(value: object) -> str:
    data = json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    )
    return hashlib.sha256(data.encode()).hexdigest()


def _record[M: BaseModel](model: type[M], row: sqlite3.Row | None) -> M:
    if row is None:
        raise TaskNotFoundError("Task or run does not exist")
    fields = dict(row)
    if fields.get("error") is not None:
        fields["error"] = json.loads(fields["error"])
    return model.model_validate_json(json.dumps(fields))


class SQLiteTaskStore(TaskStore, EventLog):
    def __init__(
        self,
        path: str | Path,
        *,
        clock: Callable[[], datetime] = utcnow,
        notifier: EventNotifier | None = None,
        notification_loop: asyncio.AbstractEventLoop | None = None,
        redactor: RedactionPolicy | None = None,
        trace_callback: Callable[[str], None] | None = None,
    ) -> None:
        self.clock = clock
        self.redactor = redactor if redactor is not None else SecretRedactor()
        self.notifier = notifier if notifier is not None else InProcessEventNotifier()
        self._publish = bind_publisher(self.notifier, notification_loop)
        self._lock = Lock()
        self._db = sqlite3.connect(path, isolation_level=None, check_same_thread=False, timeout=5)
        self._db.row_factory = sqlite3.Row
        self._db.set_trace_callback(trace_callback)
        self._db.execute("PRAGMA foreign_keys=ON")
        self._db.execute("PRAGMA busy_timeout=5000")
        self._db.execute("PRAGMA synchronous=FULL")
        self._wakeups: dict[str, int] = {}

    def close(self) -> None:
        with self._lock:
            self._db.close()

    def migrate(self) -> None:
        with self._lock:
            self._db.execute("PRAGMA journal_mode=WAL")
            try:
                self._db.executescript(SCHEMA)
            except BaseException:
                self._db.rollback()
                raise

    @contextmanager
    def _write(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            self._db.execute("BEGIN IMMEDIATE")
            try:
                yield self._db
                self._db.commit()
            except BaseException:
                self._db.rollback()
                raise
            finally:
                wakeups, self._wakeups = self._wakeups, {}
        for task_id, seq in wakeups.items():
            self._publish(task_id, seq)

    @staticmethod
    def _task(db: sqlite3.Connection, task_id: str) -> TaskRecord:
        row = db.execute(
            f"SELECT {_TASK_COLUMNS} FROM tasks WHERE task_id=?", (task_id,)
        ).fetchone()
        return _record(TaskRecord, row)

    @staticmethod
    def _run(db: sqlite3.Connection, run_id: str) -> RunRecord:
        row = db.execute("SELECT * FROM runs WHERE run_id=?", (run_id,)).fetchone()
        return _record(RunRecord, row)

    def get_task_head(self, task_id: str) -> TaskRecord:
        with self._lock:
            return self._task(self._db, task_id)

    def get_run(self, run_id: str) -> RunRecord:
        with self._lock:
            return self._run(self._db, run_id)

    def get_task_input(self, task_id: str) -> JsonObject:
        with self._lock:
            row = self._db.execute(
                "SELECT input_json FROM tasks WHERE task_id=?", (task_id,)
            ).fetchone()
        if row is None:
            raise TaskNotFoundError("Task does not exist")
        return _OBJECT.validate_json(row[0])

    def list_events(self, task_id: str, after_seq: int = 0, limit: int = 200) -> list[TaskEvent]:
        if limit < 1:
            raise ValueError("limit must be positive")
        if after_seq >= (1 << 63) - 1:
            return []
        with self._lock:
            rows = self._db.execute(
                "SELECT body FROM events WHERE task_id=? AND seq>? ORDER BY seq LIMIT ?",
                (task_id, max(after_seq, 0), min(limit, (1 << 63) - 1)),
            ).fetchall()
        return [TaskEvent.model_validate_json(row[0]) for row in rows]

    def _event(
        self,
        db: sqlite3.Connection,
        task_id: str,
        run_id: str,
        kind: EventKind,
        payload: JsonObject,
        correlation: str,
        dedup_key: str | None = None,
        *,
        system: bool = False,
    ) -> TaskEvent:
        now = self.clock()
        seq = db.execute(
            "UPDATE tasks SET last_event_seq=last_event_seq+1, updated_at=? "
            "WHERE task_id=? RETURNING last_event_seq",
            (stamp(now), task_id),
        ).fetchone()[0]
        clean = self.redactor.object(payload)
        if kind == "delta" and isinstance(clean.get("text"), str):
            clean["text"] = self.redactor.delta(str(clean["text"]))
        if system:
            dedup_key = f"{run_id}-{seq}"
            if db.execute(
                "SELECT 1 FROM events WHERE task_id=? AND dedup_key=?", (task_id, dedup_key)
            ).fetchone():
                dedup_key = None
        event = TaskEvent(
            task_id=task_id,
            run_id=run_id,
            seq=seq,
            type=kind,
            payload=clean,
            dedup_key=dedup_key,
            correlation_id=self.redactor.text(correlation),
            created_at=now,
        )
        db.execute(
            "INSERT INTO events(task_id,seq,run_id,dedup_key,body) VALUES (?,?,?,?,?)",
            (task_id, seq, run_id, event.dedup_key, event.model_dump_json()),
        )
        self._wakeups[task_id] = seq
        return event

    @staticmethod
    def _lookup_receipt(
        db: sqlite3.Connection,
        ctx: IdempotencyContext,
        operation_digest: str | None = None,
    ) -> sqlite3.Row | None:
        row: sqlite3.Row | None = db.execute(
            "SELECT * FROM idempotency WHERE scope_id=? AND endpoint=? AND idempotency_key=?",
            (ctx.scope_id, ctx.endpoint, ctx.idempotency_key),
        ).fetchone()
        if row is not None:
            receipt = IdempotencyRecord.model_validate_json(row["body"])
            if receipt.request_digest != ctx.request_digest or (
                operation_digest is not None and row["operation_digest"] != operation_digest
            ):
                message = "Key already binds a different request."
                raise IdempotencyMismatchError(
                    message,
                    details={
                        "code": "IDEMPOTENCY_MISMATCH",
                        "message": message,
                        "idempotency_key": ctx.idempotency_key,
                        "stored_digest": receipt.request_digest,
                        "request_digest": ctx.request_digest,
                    },
                )
        return row

    def get_receipt(self, ctx: IdempotencyContext) -> IdempotencyRecord | None:
        """Read an earlier command response, including after a terminal commit."""
        with self._lock:
            row = self._lookup_receipt(self._db, ctx)
            return IdempotencyRecord.model_validate_json(row["body"]) if row else None

    def _save_receipt(
        self,
        db: sqlite3.Connection,
        receipt: IdempotencyRecord,
        operation_digest: str,
        event: TaskEvent | None = None,
    ) -> None:
        db.execute(
            "INSERT INTO idempotency VALUES (?,?,?,?,?,?)",
            (
                receipt.scope_id,
                receipt.endpoint,
                receipt.idempotency_key,
                receipt.model_dump_json(),
                operation_digest,
                event.model_dump_json() if event else None,
            ),
        )

    @staticmethod
    def _scope(ctx: IdempotencyContext, scope_id: str) -> None:
        if ctx.scope_id != scope_id:
            raise InvalidStateTransitionError("Receipt scope differs from task scope")

    def create_task(
        self, req: CreateTaskRequest, idempotency: IdempotencyContext | None = None
    ) -> TaskReceipt:
        with self._write() as db:
            operation = digest(req.model_dump(exclude={"trace_id"}))
            if idempotency is not None:
                self._scope(idempotency, req.scope_id)
                existing = self._lookup_receipt(db, idempotency, operation)
                if existing:
                    return TaskReceipt.model_validate(
                        IdempotencyRecord.model_validate_json(existing["body"]).response_body
                    )
            task_id, run_id = str(uuid4()), str(uuid4())
            now = stamp(self.clock())
            db.execute(
                "INSERT INTO tasks VALUES (?,?,?,'queued',?,0,?,?,?,?,?,?)",
                (
                    task_id,
                    req.scope_id,
                    req.task_type,
                    run_id,
                    digest(req.payload),
                    json.dumps(req.payload, allow_nan=False),
                    req.trace_id,
                    req.created_by,
                    now,
                    now,
                ),
            )
            db.execute(
                "INSERT INTO runs(run_id,task_id,attempt,status,fence) VALUES (?,?,1,'queued',0)",
                (run_id, task_id),
            )
            self._event(
                db,
                task_id,
                run_id,
                "state_changed",
                {"status": "queued"},
                req.trace_id,
                system=True,
            )
            receipt = TaskReceipt(
                scope_id=req.scope_id,
                task_id=task_id,
                run_id=run_id,
                state="queued",
                result_digest=None,
                idempotency_key=idempotency.idempotency_key if idempotency else None,
            )
            if idempotency:
                self._save_receipt(
                    db,
                    IdempotencyRecord(
                        **idempotency.model_dump(),
                        http_status=202,
                        response_body=receipt.model_dump(mode="json"),
                        created_at=self.clock(),
                    ),
                    operation,
                )
            return receipt

    @staticmethod
    def _set_status(
        db: sqlite3.Connection, run: RunRecord, status: TaskStatus, *, release: bool = False
    ) -> None:
        clear = ", lease_owner=NULL, lease_expires_at=NULL" if release or status in TERMINAL else ""
        db.execute(f"UPDATE runs SET status=?{clear} WHERE run_id=?", (status, run.run_id))
        db.execute(
            "UPDATE tasks SET status=?, active_run_id=? WHERE task_id=?",
            (status, None if status in TERMINAL else run.run_id, run.task_id),
        )

    def _claim(self, db: sqlite3.Connection, run: RunRecord, owner: str, seconds: int) -> RunRecord:
        if not owner or seconds < 1:
            raise ValueError("A nonempty owner and positive lease duration are required")
        self._set_status(db, run, "running")
        db.execute(
            "UPDATE runs SET fence=fence+1, lease_owner=?, lease_expires_at=? WHERE run_id=?",
            (owner, stamp(self.clock() + timedelta(seconds=seconds)), run.run_id),
        )
        self._event(
            db,
            run.task_id,
            run.run_id,
            "state_changed",
            {"status": "running", "fence": run.fence + 1},
            self._task(db, run.task_id).trace_id,
            system=True,
        )
        return self._run(db, run.run_id)

    def claim_run(self, run_id: str, owner_id: str, lease_seconds: int) -> RunRecord | None:
        with self._write() as db:
            run = self._run(db, run_id)
            return self._claim(db, run, owner_id, lease_seconds) if run.status == "queued" else None

    def claim_next_run(
        self, owner_id: str, lease_seconds: int, task_types: Sequence[str] | None = None
    ) -> RunRecord | None:
        query = "SELECT r.* FROM runs r JOIN tasks t ON r.task_id=t.task_id WHERE r.status='queued'"
        if task_types is not None:
            if not task_types:
                return None
            query += " AND t.task_type IN (" + ",".join("?" for _ in task_types) + ")"
        with self._write() as db:
            row = db.execute(
                query + " ORDER BY t.created_at,t.task_id LIMIT 1", tuple(task_types or ())
            ).fetchone()
            return (
                self._claim(db, _record(RunRecord, row), owner_id, lease_seconds) if row else None
            )

    def _fenced(self, db: sqlite3.Connection, lease: RunLease) -> RunRecord:
        run = self._run(db, lease.run_id)
        if (
            run.task_id != lease.task_id
            or run.lease_owner != lease.lease_owner
            or run.fence != lease.fence
            or run.lease_expires_at is None
            or run.lease_expires_at <= self.clock()
        ):
            raise StaleFenceError("Run lease is no longer current")
        return run

    def assert_fence(self, lease: RunLease) -> RunRecord:
        with self._write() as db:
            return self._fenced(db, lease)

    def renew_lease(self, run_id: str, owner_id: str, fence: int, lease_seconds: int) -> bool:
        if lease_seconds < 1:
            raise ValueError("Lease duration must be positive")
        with self._write() as db:
            now = self.clock()
            updated = db.execute(
                "UPDATE runs SET lease_expires_at=? WHERE run_id=? AND "
                "lease_owner=? AND fence=? AND lease_expires_at>?",
                (
                    stamp(now + timedelta(seconds=lease_seconds)),
                    run_id,
                    owner_id,
                    fence,
                    stamp(now),
                ),
            )
            if not updated.rowcount:
                raise StaleFenceError("Run lease is no longer current")
            return True

    def append_event_and_transition(self, cmd: TransitionCommand) -> TaskEvent:
        with self._write() as db:
            operation = ""
            if cmd.receipt or cmd.dedup_key:
                operation = digest(
                    cmd.model_dump(mode="json", exclude={"receipt", "correlation_id"})
                )
            if cmd.receipt:
                self._scope(cmd.receipt, self._task(db, cmd.task_id).scope_id)
                existing = self._lookup_receipt(db, cmd.receipt, operation)
                if existing:
                    event = TaskEvent.model_validate_json(existing["event_body"])
                    # A successful terminal command retired its own lease. Return the
                    # committed event on exact replay without issuing another write.
                    if event.type != "terminal":
                        self._fenced(db, cmd)
                    return event
            run = self._fenced(db, cmd)
            existing = None
            if cmd.dedup_key:
                existing = db.execute(
                    "SELECT body,operation_digest FROM events WHERE task_id=? AND dedup_key=?",
                    (cmd.task_id, cmd.dedup_key),
                ).fetchone()
            if existing:
                if existing["operation_digest"] != operation:
                    raise InvalidStateTransitionError("Deduplication key binds another event")
                event = TaskEvent.model_validate_json(existing["body"])
            else:
                event = self._transition(db, cmd, run)
                if cmd.dedup_key:
                    db.execute(
                        "UPDATE events SET operation_digest=? WHERE task_id=? AND seq=?",
                        (operation, cmd.task_id, event.seq),
                    )
            if cmd.receipt:
                safe = cmd.receipt.model_copy(
                    update={"response_body": self.redactor.object(cmd.receipt.response_body)}
                )
                self._save_receipt(db, safe, operation, event)
            return event

    append_event = append_event_and_transition

    def _transition(
        self, db: sqlite3.Connection, cmd: TransitionCommand, run: RunRecord
    ) -> TaskEvent:
        if cmd.type in {"intervention_opened", "intervention_resolved"}:
            raise InvalidStateTransitionError("Use the intervention command")
        if (cmd.type == "terminal") != (cmd.status in TERMINAL):
            raise InvalidStateTransitionError("Terminal event and terminal status must coincide")
        payload = cmd.payload.copy()
        if cmd.status:
            allowed = {
                "running": {"succeeded", "failed", "cancelling", "cancelled"},
                "cancelling": {"cancelled"},
            }
            if cmd.status not in allowed.get(run.status, set()):
                raise InvalidStateTransitionError("Invalid run state transition")
            if cmd.status == "cancelling" and cmd.type != "state_changed":
                raise InvalidStateTransitionError("Cancellation requires a state change event")
            payload["status"] = cmd.status
            self._set_status(db, run, cmd.status)
            if cmd.status == "failed":
                db.execute(
                    "UPDATE runs SET error=? WHERE run_id=?",
                    (json.dumps(self.redactor.object(payload)), run.run_id),
                )
        elif cmd.type == "state_changed":
            raise InvalidStateTransitionError("State change requires a status")
        if cmd.checkpoint_ref:
            db.execute(
                "UPDATE runs SET checkpoint_ref=? WHERE run_id=?", (cmd.checkpoint_ref, run.run_id)
            )
        return self._event(
            db, run.task_id, run.run_id, cmd.type, payload, cmd.correlation_id, cmd.dedup_key
        )

    def finalize_run(self, lease: RunLease, outcome: RunOutcome, correlation_id: str) -> TaskEvent:
        with self._write() as db:
            run = self._fenced(db, lease)
            if outcome.status == "waiting_input" and run.status == "waiting_input":
                # Park a durable question. A response or deadline wakes it without a worker.
                self._set_status(db, run, "waiting_input", release=True)
                row = db.execute(
                    "SELECT body FROM events WHERE run_id=? "
                    "AND json_extract(body,'$.type')='intervention_opened' "
                    "ORDER BY seq DESC LIMIT 1",
                    (run.run_id,),
                ).fetchone()
                return TaskEvent.model_validate_json(row[0])
            status = "cancelled" if run.status == "cancelling" else outcome.status
            if run.status == "waiting_input" and status in {"failed", "cancelled"}:
                self._resolve_pending(db, run, "cancelled", correlation_id)
                self._set_status(db, run, "running")
                run = self._run(db, run.run_id)
            cmd = TransitionCommand(
                **lease.model_dump(),
                type="terminal",
                status=status,
                payload=outcome.payload,
                correlation_id=correlation_id,
            )
            return self._transition(db, cmd, run)

    def open_intervention(self, req: OpenInterventionRequest) -> InterventionRecord:
        with self._write() as db:
            run = self._fenced(db, req)
            if run.status != "running":
                raise InvalidStateTransitionError("Only a running task can request input")
            if req.deadline_at <= self.clock():
                raise InterventionExpiredError("Intervention deadline has passed")
            record = InterventionRecord(
                intervention_id=str(uuid4()),
                task_id=req.task_id,
                run_id=req.run_id,
                fence=req.fence,
                kind=req.kind,
                target_revision=req.target_revision,
                prompt=self.redactor.text(req.prompt),
                response_schema=req.response_schema,
                deadline_at=req.deadline_at,
                status="pending",
            )
            db.execute(
                "INSERT INTO interventions VALUES (?,?,?,'pending',?)",
                (
                    record.intervention_id,
                    run.run_id,
                    stamp(req.deadline_at),
                    record.model_dump_json(),
                ),
            )
            self._set_status(db, run, "waiting_input")
            self._event(
                db,
                run.task_id,
                run.run_id,
                "intervention_opened",
                {"intervention_id": record.intervention_id, "status": "waiting_input"},
                req.correlation_id,
                system=True,
            )
            return record

    create_intervention = open_intervention

    def get_intervention(self, intervention_id: str) -> InterventionRecord:
        with self._lock:
            return self._intervention(self._db, intervention_id)

    @staticmethod
    def _intervention(db: sqlite3.Connection, intervention_id: str) -> InterventionRecord:
        row = db.execute(
            "SELECT body FROM interventions WHERE intervention_id=?", (intervention_id,)
        ).fetchone()
        if row is None:
            raise TaskNotFoundError("Intervention does not exist")
        return InterventionRecord.model_validate_json(row[0])

    def _finish_intervention(
        self, db: sqlite3.Connection, record: InterventionRecord, correlation: str
    ) -> None:
        db.execute(
            "UPDATE interventions SET status=?, body=? WHERE intervention_id=?",
            (record.status, record.model_dump_json(), record.intervention_id),
        )
        self._event(
            db,
            record.task_id,
            record.run_id,
            "intervention_resolved",
            {
                "intervention_id": record.intervention_id,
                "status": record.status,
                "target_revision": record.target_revision,
                "responded_by": record.responded_by,
            },
            correlation,
            system=True,
        )

    def _resolve_pending(
        self, db: sqlite3.Connection, run: RunRecord, status: str, correlation: str
    ) -> None:
        row = db.execute(
            "SELECT body FROM interventions WHERE run_id=? AND status='pending'", (run.run_id,)
        ).fetchone()
        if row:
            question = InterventionRecord.model_validate_json(row[0])
            self._finish_intervention(
                db, question.model_copy(update={"status": status}), correlation
            )

    def _expire(self, db: sqlite3.Connection, run: RunRecord, correlation: str) -> None:
        self._resolve_pending(db, run, "expired", correlation)
        self._set_status(db, run, "failed")
        error = {"code": "INTERVENTION_EXPIRED"}
        db.execute("UPDATE runs SET error=? WHERE run_id=?", (json.dumps(error), run.run_id))
        self._event(
            db,
            run.task_id,
            run.run_id,
            "terminal",
            {"status": "failed", **error},
            correlation,
            system=True,
        )

    def respond_intervention(self, req: RespondInterventionRequest) -> InterventionRecord:
        with self._write() as db:
            question = self._intervention(db, req.intervention_id)
            head = self._task(db, question.task_id)
            self._scope(req.idempotency, head.scope_id)
            operation = digest(
                req.model_dump(mode="json", exclude={"idempotency", "correlation_id"})
            )
            existing = self._lookup_receipt(db, req.idempotency, operation)
            if existing:
                receipt = IdempotencyRecord.model_validate_json(existing["body"])
                return InterventionRecord.model_validate_json(json.dumps(receipt.response_body))
            if question.status == "expired":
                raise InterventionExpiredError("Intervention deadline has passed")
            if question.target_revision != req.target_revision or question.status != "pending":
                raise InvalidStateTransitionError("Response requires a pending matching revision")
            run = self._run(db, question.run_id)
            if (
                head.active_run_id != run.run_id
                or run.status != "waiting_input"
                or question.fence != run.fence
            ):
                raise StaleFenceError("Intervention belongs to an inactive lease")
            now = self.clock()
            if question.deadline_at <= now:
                self._expire(db, run, req.correlation_id)
            else:
                if run.lease_expires_at is not None and run.lease_expires_at <= now:
                    raise StaleFenceError("Intervention belongs to an expired lease")
                clean = self.redactor.object({"response": req.response})
                answered = question.model_copy(
                    update={
                        "status": "answered",
                        "response": clean["response"],
                        "responded_by": req.actor,
                    }
                )
                self._finish_intervention(db, answered, req.correlation_id)
                self._set_status(db, run, "queued", release=True)
                self._event(
                    db,
                    run.task_id,
                    run.run_id,
                    "state_changed",
                    {"status": "queued"},
                    req.correlation_id,
                    system=True,
                )
                self._save_receipt(
                    db,
                    IdempotencyRecord(
                        **req.idempotency.model_dump(),
                        http_status=200,
                        response_body=answered.model_dump(mode="json"),
                        created_at=now,
                    ),
                    operation,
                )
                return answered
        # Commit the expiry before reporting the conflict to the caller.
        raise InterventionExpiredError("Intervention deadline has passed")

    respond_to_intervention = respond_intervention

    def cancel_task(
        self, task_id: str, idempotency: IdempotencyContext | None = None
    ) -> TaskRecord:
        with self._write() as db:
            head = self._task(db, task_id)
            operation = digest({"cancel": task_id})
            if idempotency:
                self._scope(idempotency, head.scope_id)
                existing = self._lookup_receipt(db, idempotency, operation)
                if existing:
                    body = IdempotencyRecord.model_validate_json(existing["body"]).response_body
                    return TaskRecord.model_validate_json(json.dumps(body))
            if head.active_run_id and head.status != "cancelling":
                run = self._run(db, head.active_run_id)
                self._resolve_pending(db, run, "cancelled", head.trace_id)
                status: TaskStatus = "cancelling" if run.status == "running" else "cancelled"
                self._set_status(db, run, status)
                self._event(
                    db,
                    task_id,
                    run.run_id,
                    "terminal" if status == "cancelled" else "state_changed",
                    {"status": status},
                    head.trace_id,
                    system=True,
                )
                head = self._task(db, task_id)
            if idempotency:
                self._save_receipt(
                    db,
                    IdempotencyRecord(
                        **idempotency.model_dump(),
                        http_status=200,
                        response_body=head.model_dump(mode="json"),
                        created_at=self.clock(),
                    ),
                    operation,
                )
            return head

    def recover_expired_leases(self, now: datetime) -> list[RunRecord]:
        recovered: list[RunRecord] = []
        with self._write() as db:
            cutoff = stamp(now)
            for row in db.execute(
                "SELECT run_id FROM interventions WHERE status='pending' AND deadline_at<=?",
                (cutoff,),
            ).fetchall():
                run = self._run(db, row[0])
                self._expire(db, run, self._task(db, run.task_id).trace_id)
                recovered.append(self._run(db, run.run_id))
            for row in db.execute(
                "SELECT * FROM runs WHERE lease_expires_at<=?", (cutoff,)
            ).fetchall():
                run = _record(RunRecord, row)
                trace = self._task(db, run.task_id).trace_id
                self._resolve_pending(db, run, "cancelled", trace)
                if run.status == "cancelling":
                    self._set_status(db, run, "cancelled")
                    self._event(
                        db,
                        run.task_id,
                        run.run_id,
                        "terminal",
                        {"status": "cancelled"},
                        trace,
                        system=True,
                    )
                    recovered.append(self._run(db, run.run_id))
                    continue
                self._set_status(db, run, "failed")
                db.execute(
                    "UPDATE runs SET error=? WHERE run_id=?",
                    ('{"code":"LEASE_EXPIRED"}', run.run_id),
                )
                next_id = str(uuid4())
                db.execute(
                    "INSERT INTO runs(run_id,task_id,attempt,status,fence,checkpoint_ref) "
                    "VALUES (?,?,?,'queued',?,?)",
                    (next_id, run.task_id, run.attempt + 1, run.fence, run.checkpoint_ref),
                )
                db.execute(
                    "UPDATE tasks SET status='queued',active_run_id=? WHERE task_id=?",
                    (next_id, run.task_id),
                )
                self._event(
                    db,
                    run.task_id,
                    next_id,
                    "state_changed",
                    {"status": "queued", "previous_run_id": run.run_id, "reason": "lease_expired"},
                    trace,
                    system=True,
                )
                recovered.append(self._run(db, next_id))
        return recovered
