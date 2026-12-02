import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import timedelta
from pathlib import Path
from threading import Barrier

import pytest
from ancrel_task_runtime.context import RunContext, TaskCancelledError
from ancrel_task_runtime.errors import (
    IdempotencyMismatchError,
    InterventionExpiredError,
    InvalidStateTransitionError,
    StaleFenceError,
)
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    IdempotencyRecord,
    OpenInterventionRequest,
    RespondInterventionRequest,
    RunLease,
    RunOutcome,
    RunRecord,
    TaskReceipt,
    TransitionCommand,
)
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from task_runtime_clock import Clock


def question(ctx: RunContext, clock: Clock) -> OpenInterventionRequest:
    return OpenInterventionRequest(
        **ctx.lease.model_dump(),
        kind="publish_approval",
        target_revision="rev-1",
        prompt="Approve this revision?",
        response_schema={"type": "boolean"},
        deadline_at=clock() + timedelta(seconds=20),
        correlation_id="trace-1",
    )


def test_competing_submissions_claims_and_active_index(
    tmp_path: Path, store: SQLiteTaskStore, submission: CreateTaskRequest, key: IdempotencyContext
) -> None:
    path = tmp_path / "tasks.db"
    gate = Barrier(4)

    def submit(_: int) -> TaskReceipt:
        with closing(SQLiteTaskStore(path)) as db:
            gate.wait()
            return db.create_task(submission, key)

    def claim(i: int) -> RunRecord | None:
        with closing(SQLiteTaskStore(path)) as db:
            gate.wait()
            return db.claim_next_run(str(i), 30)

    with ThreadPoolExecutor(max_workers=4) as pool:
        receipts = list(pool.map(submit, range(4)))
        assert len({r.task_id for r in receipts}) == 1
        runs = [r for r in pool.map(claim, range(4)) if r]
    assert len(runs) == 1
    run = runs[0]
    assert run.fence == 1
    assert store.get_task_head(run.task_id).last_event_seq == 2
    with closing(sqlite3.connect(path)) as db, pytest.raises(sqlite3.IntegrityError):
        db.execute(
            "INSERT INTO runs(run_id,task_id,status,attempt,fence) VALUES ('other',?,'queued',2,0)",
            (run.task_id,),
        )


def test_f1_replay_survives_restart_and_scope_conflict(
    tmp_path: Path, store: SQLiteTaskStore, submission: CreateTaskRequest, key: IdempotencyContext
) -> None:
    original = store.create_task(submission, key)
    store.cancel_task(original.task_id)
    with closing(SQLiteTaskStore(tmp_path / "tasks.db")) as fresh:
        assert fresh.create_task(submission, key) == original
        assert fresh.get_task_head(original.task_id).status == "cancelled"
        with pytest.raises(IdempotencyMismatchError) as ex:
            fresh.create_task(submission, key.model_copy(update={"request_digest": "0" * 64}))
        assert ex.value.http_status == 409
        assert ex.value.details["stored_digest"] == key.request_digest
        with pytest.raises(IdempotencyMismatchError):
            fresh.create_task(submission.model_copy(update={"payload": {"input": "changed"}}), key)
        with pytest.raises(InvalidStateTransitionError):
            fresh.create_task(submission, key.model_copy(update={"scope_id": "another"}))
        assert (
            fresh.create_task(submission, key.model_copy(update={"endpoint": "another"}))
            != original
        )


def test_f5_revived_worker_is_fenced_and_checkpoint_survives(
    store: SQLiteTaskStore, ctx: RunContext, clock: Clock
) -> None:
    a = ctx.lease
    ctx.save_checkpoint("checkpoint-A")
    clock.advance(30)
    with pytest.raises(StaleFenceError):
        store.renew_lease(a.run_id, a.lease_owner, a.fence, 30)
    (recovered,) = store.recover_expired_leases(clock())
    assert recovered.run_id != a.run_id
    assert recovered.checkpoint_ref == "checkpoint-A"
    b = store.claim_next_run("worker-B", 30)
    assert b and b.fence == 2 and b.attempt == 2
    assert store.recover_expired_leases(clock()) == []
    success = RunOutcome(status="succeeded", payload={})
    for action in (
        ctx.assert_fence,
        lambda: ctx.emit("artifact_emitted", {"ref": "a"}),
        lambda: ctx.save_checkpoint("old"),
        lambda: ctx.open_intervention(question(ctx, clock)),
        lambda: ctx.finalize_in_tx(success),
    ):
        with pytest.raises(StaleFenceError):
            action()
    current = RunLease(task_id=b.task_id, run_id=b.run_id, lease_owner="worker-B", fence=b.fence)
    terminal = store.finalize_run(current, success, "trace-1")
    assert terminal.type == "terminal" and terminal.seq == 6
    assert store.get_task_head(b.task_id).active_run_id is None
    assert [e.seq for e in store.list_events(b.task_id)] == list(range(1, 7))


def test_atomic_transition_event_and_receipt(
    tmp_path: Path, ctx: RunContext, store: SQLiteTaskStore, key: IdempotencyContext, clock: Clock
) -> None:
    receipt = IdempotencyRecord(
        **key.model_dump(), http_status=202, response_body={"accepted": True}, created_at=clock()
    )
    cmd = TransitionCommand(
        **ctx.lease.model_dump(),
        type="state_changed",
        status="cancelling",
        payload={},
        receipt=receipt,
        correlation_id="trace-1",
        dedup_key="cancel",
    )
    with closing(sqlite3.connect(tmp_path / "tasks.db")) as db:
        db.execute(
            "CREATE TRIGGER fail BEFORE INSERT ON idempotency BEGIN "
            "SELECT RAISE(ABORT,'injected'); END"
        )
        with pytest.raises(sqlite3.IntegrityError, match="injected"):
            store.append_event(cmd)
        assert store.get_task_head(cmd.task_id).status == "running"
        assert len(store.list_events(cmd.task_id)) == 2
        db.execute("DROP TRIGGER fail")
        event = store.append_event(cmd)
        assert store.append_event(cmd) == event
        assert store.append_event(cmd.model_copy(update={"receipt": None})) == event
        assert store.get_task_head(cmd.task_id).last_event_seq == 3
        (stored,) = db.execute("SELECT body FROM idempotency").fetchone()
        assert IdempotencyRecord.model_validate_json(stored) == receipt
    with pytest.raises(TaskCancelledError):
        ctx.check_cancelled()
    terminal = ctx.finalize(RunOutcome(status="succeeded", payload={}))
    assert terminal.payload["status"] == "cancelled"


def test_trace_shows_no_schema_work_on_hot_paths(
    tmp_path: Path, submission: CreateTaskRequest
) -> None:
    sql: list[str] = []
    with closing(SQLiteTaskStore(tmp_path / "trace.db", trace_callback=sql.append)) as store:
        store.migrate()
        assert any("idx_runs_single_active" in statement for statement in sql)
        sql.clear()
        receipt = store.create_task(submission)
        run = store.claim_next_run("worker", 30)
        assert run
        lease = RunLease(
            task_id=run.task_id, run_id=run.run_id, lease_owner="worker", fence=run.fence
        )
        ctx = RunContext(store, lease)
        ctx.emit("progress", {})
        assert store.renew_lease(run.run_id, "worker", lease.fence, 30)
        ctx.finalize(RunOutcome(status="succeeded", payload={}))
        assert len(store.list_events(receipt.task_id)) == 4
        assert "BEGIN IMMEDIATE" in sql
        assert not any(
            s.strip().upper().startswith(("PRAGMA", "CREATE", "ALTER", "DROP"))
            or "SQLITE_MASTER" in s.upper()
            or "SQLITE_SCHEMA" in s.upper()
            for s in sql
        )


@pytest.mark.parametrize("expire_in_recovery", [False, True])
def test_expired_intervention_is_durably_failed(
    store: SQLiteTaskStore,
    ctx: RunContext,
    clock: Clock,
    key: IdempotencyContext,
    expire_in_recovery: bool,
) -> None:
    opened = ctx.open_intervention(question(ctx, clock))
    ctx.finalize(RunOutcome(status="waiting_input", payload={}))
    clock.advance(20)
    if expire_in_recovery:
        assert store.recover_expired_leases(clock())[0].status == "failed"
    with pytest.raises(InterventionExpiredError):
        store.respond_to_intervention(
            RespondInterventionRequest(
                intervention_id=opened.intervention_id,
                target_revision="rev-1",
                actor="operator",
                response=True,
                correlation_id="response-1",
                idempotency=key,
            )
        )
    expired = store.get_intervention(opened.intervention_id)
    assert expired.status == "expired" and expired.response is None
    assert store.list_events(opened.task_id)[-1].payload["status"] == "failed"


def test_answer_binds_scope_revision_and_fence(
    store: SQLiteTaskStore, ctx: RunContext, clock: Clock, key: IdempotencyContext
) -> None:
    opened = store.create_intervention(question(ctx, clock))
    request = RespondInterventionRequest(
        intervention_id=opened.intervention_id,
        target_revision="rev-1",
        actor="operator",
        response=False,
        correlation_id="response-1",
        idempotency=key,
    )
    with pytest.raises(InvalidStateTransitionError):
        store.respond_intervention(request.model_copy(update={"target_revision": "rev-2"}))
    answered = store.respond_intervention(request)
    assert answered.response is False and answered.status == "answered"
    assert store.respond_intervention(request) == answered
    with pytest.raises(IdempotencyMismatchError):
        store.respond_intervention(request.model_copy(update={"response": True}))
    run = store.claim_next_run("worker-2", 30)
    assert run and run.fence == opened.fence + 1
    with pytest.raises(StaleFenceError):
        ctx.finalize(RunOutcome(status="succeeded", payload={}))


def test_cancelling_crashed_worker_and_pending_question(
    store: SQLiteTaskStore, ctx: RunContext, clock: Clock, submission: CreateTaskRequest
) -> None:
    opened = store.open_intervention(question(ctx, clock))
    assert store.cancel_task(opened.task_id).status == "cancelled"
    assert store.get_intervention(opened.intervention_id).status == "cancelled"
    other = store.create_task(submission)
    assert store.claim_next_run("other", 2)
    assert store.cancel_task(other.task_id).status == "cancelling"
    clock.advance(2)
    (recovered,) = store.recover_expired_leases(clock())
    assert recovered.status == "cancelled"
    final = store.cancel_task(other.task_id)
    assert final.status == "cancelled" and final.last_event_seq == 4


def test_replaying_cancellation_returns_original_state(
    store: SQLiteTaskStore, ctx: RunContext, key: IdempotencyContext
) -> None:
    key = key.model_copy(update={"endpoint": "cancel"})
    original = store.cancel_task(ctx.lease.task_id, key)
    assert original.status == "cancelling"
    ctx.finalize(RunOutcome(status="cancelled", payload={}))
    assert store.cancel_task(ctx.lease.task_id, key) == original
    assert store.get_task_head(ctx.lease.task_id).status == "cancelled"


def test_terminal_command_replays_its_retired_lease_receipt(
    store: SQLiteTaskStore, ctx: RunContext, key: IdempotencyContext, clock: Clock
) -> None:
    record = IdempotencyRecord(
        **key.model_dump(), response_body={"done": True}, http_status=200, created_at=clock()
    )
    cmd = TransitionCommand(
        **ctx.lease.model_dump(),
        type="terminal",
        status="succeeded",
        payload={},
        correlation_id="trace-1",
        receipt=record,
    )
    final = store.append_event(cmd)
    assert store.append_event(cmd) == final
    assert store.get_receipt(key) == record
    assert store.get_task_head(ctx.lease.task_id).last_event_seq == final.seq
    with pytest.raises(StaleFenceError):
        ctx.emit("progress", {})


def test_intervention_rejects_expired_owner_before_recovery(
    store: SQLiteTaskStore, ctx: RunContext, clock: Clock, key: IdempotencyContext
) -> None:
    req = question(ctx, clock).model_copy(update={"deadline_at": clock() + timedelta(hours=1)})
    opened = store.open_intervention(req)
    clock.advance(30)
    response = RespondInterventionRequest(
        intervention_id=opened.intervention_id,
        target_revision="rev-1",
        actor="operator",
        response=True,
        correlation_id="reply",
        idempotency=key,
    )
    with pytest.raises(StaleFenceError):
        store.respond_intervention(response)

    (recovered,) = store.recover_expired_leases(clock())
    assert recovered.status == "queued"
    assert store.get_intervention(opened.intervention_id).status == "cancelled"
    with pytest.raises(InvalidStateTransitionError):
        store.respond_intervention(response)
