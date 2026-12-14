import asyncio
from contextlib import closing
from pathlib import Path

import pytest
from ancrel_task_runtime.context import RunContext
from ancrel_task_runtime.deltas import DeltaCoalescer
from ancrel_task_runtime.models import CreateTaskRequest, RunLease, RunOutcome
from ancrel_task_runtime.ports import RunContextProtocol
from ancrel_task_runtime.redaction import SecretRedactor
from ancrel_task_runtime.runner import TaskRunner
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from ancrel_task_runtime.sse import stream_task_events
from task_runtime_clock import Clock


@pytest.mark.asyncio
async def test_delta_size_time_and_non_delta_barriers(
    ctx: RunContext, store: SQLiteTaskStore
) -> None:
    ctx.emit_text("é" * 1023)
    assert store.get_task_head(ctx.lease.task_id).last_event_seq == 2
    ctx.emit_text("é")
    assert store.get_task_head(ctx.lease.task_id).last_event_seq == 3
    ctx.emit_text("partial")
    ctx.emit("progress", {"percent": 50})
    ctx.emit_text("before final")
    ctx.finalize(RunOutcome(status="succeeded", payload={}))
    events = store.list_events(ctx.lease.task_id, after_seq=2)
    assert [e.type for e in events] == ["delta", "delta", "progress", "delta", "terminal"]
    assert [e.payload["text"] for e in events if e.type == "delta"] == [
        "é" * 1024,
        "partial",
        "before final",
    ]
    seen: list[str] = []
    available = asyncio.Event()

    def write(text: str) -> None:
        seen.append(text)
        available.set()

    buffer = DeltaCoalescer(write, window_seconds=0.01)
    buffer.push("a")
    buffer.push("b")
    await asyncio.wait_for(available.wait(), 1)
    assert seen == ["ab"]


@pytest.mark.asyncio
async def test_runner_recovers_renews_and_bounds_concurrency(
    store: SQLiteTaskStore,
    submission: CreateTaskRequest,
    clock: Clock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tasks = [store.create_task(submission) for _ in range(3)]
    crashed = store.claim_next_run("crashed", 2)
    assert crashed
    clock.advance(2)
    unknown = store.create_task(submission.model_copy(update={"task_type": "unregistered"}))
    started = asyncio.Event()
    release = asyncio.Event()
    finished = asyncio.Event()
    active = peak = completed = 0

    class Executor:
        task_type = "evaluate"

        async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
            nonlocal active, peak, completed
            assert ctx.payload == submission.payload
            active += 1
            peak = max(peak, active)
            if active == 2:
                started.set()
            await release.wait()
            ctx.check_cancelled()
            active -= 1
            completed += 1
            if completed == 3:
                finished.set()
            return RunOutcome(status="succeeded", payload={})

    loop = asyncio.get_running_loop()
    renewals: asyncio.Queue[str] = asyncio.Queue()
    renew = store.renew_lease

    def notify_renewal(run_id: str, owner_id: str, fence: int, lease_seconds: int) -> bool:
        renewed = renew(run_id, owner_id, fence, lease_seconds)
        if renewed:
            loop.call_soon_threadsafe(renewals.put_nowait, run_id)
        return renewed

    monkeypatch.setattr(store, "renew_lease", notify_renewal)
    runner = TaskRunner(
        store,
        [Executor()],
        max_concurrency=2,
        lease_seconds=3,
        heartbeat_seconds=0.01,
        recovery_seconds=0.01,
        poll_seconds=0.01,
    )
    stop = asyncio.Event()
    async with asyncio.timeout(15):
        serving = asyncio.create_task(runner.serve_forever(stop))
        try:
            await started.wait()
            clock.advance(2)
            # Wait for a renewal on both held leases before crossing their original deadline.
            held = [store.get_task_head(t.task_id) for t in tasks]
            pending = {h.active_run_id for h in held if h.status == "running"}
            assert len(pending) == 2 and None not in pending
            while pending:
                run_id = await renewals.get()
                expires = store.get_run(run_id).lease_expires_at
                if expires and (expires - clock()).total_seconds() == 3:
                    pending.discard(run_id)
            clock.advance(1)
            release.set()
            await finished.wait()
        finally:
            release.set()
            stop.set()
            await serving
    assert peak == 2 and completed == 3
    assert all(store.get_task_head(t.task_id).status == "succeeded" for t in tasks)
    assert store.get_run(crashed.run_id).status == "failed"
    assert store.get_task_head(unknown.task_id).status == "queued"


@pytest.mark.asyncio
async def test_secret_redaction_before_durable_events_errors_and_sse(
    tmp_path: Path, submission: CreateTaskRequest
) -> None:
    secret = "synthetic-sensitive-credential"

    class Fails:
        task_type = "evaluate"

        async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
            ctx.emit("progress", {"nested": [{"msg": secret, "password": "credential-value"}]})
            ctx.emit("delta", {"text": secret[:12]})
            ctx.emit("delta", {"text": secret[12:]})
            assert isinstance(ctx, RunContext)
            ctx.emit_text(" " * 2048 + secret[:12])
            ctx.emit_text(secret[12:] + " done")
            raise RuntimeError(secret)

    with closing(SQLiteTaskStore(tmp_path / "secrets.db", redactor=SecretRedactor([secret]))) as db:
        db.migrate()
        task = db.create_task(submission)
        assert await TaskRunner(db, [Fails()]).run_once()
        events = db.list_events(task.task_id)
        assert events[2].payload == {"nested": [{"msg": "[REDACTED]", "password": "[REDACTED]"}]}
        assert secret not in "".join(str(e.payload["text"]) for e in events if e.type == "delta")
        assert events[-2].payload == {"text": "[REDACTED] done"}
        assert task.run_id and db.get_run(task.run_id).error == {
            "status": "failed",
            "code": "EXECUTOR_FAILED",
        }
        frames = "".join([s async for s in stream_task_events(db, task.task_id)])
        assert secret not in frames and "credential-value" not in frames


def test_terminal_state_and_fence_after_finalize(ctx: RunContext, store: SQLiteTaskStore) -> None:
    from ancrel_task_runtime.errors import InvalidStateTransitionError, StaleFenceError

    with pytest.raises(InvalidStateTransitionError):
        ctx.emit("terminal", {"status": "succeeded"})
    event = ctx.finalize(RunOutcome(status="succeeded", payload={}))
    assert event.type == "terminal"
    for owner, fence in [(ctx.lease.lease_owner, ctx.lease.fence), ("other", 8)]:
        lease = RunLease(
            task_id=ctx.lease.task_id, run_id=ctx.lease.run_id, lease_owner=owner, fence=fence
        )
        with pytest.raises(StaleFenceError):
            store.finalize_run(lease, RunOutcome(status="failed", payload={}), "trace-1")
