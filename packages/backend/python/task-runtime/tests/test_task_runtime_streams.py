import asyncio
import sqlite3
from collections.abc import AsyncIterator
from contextlib import aclosing, closing
from datetime import datetime
from pathlib import Path

import pytest
from ancrel_task_runtime.context import RunContext
from ancrel_task_runtime.errors import IdempotencyMismatchError
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    OpenInterventionRequest,
    RunLease,
    RunOutcome,
    TaskEvent,
    TaskRecord,
    TransitionCommand,
)
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore, digest
from ancrel_task_runtime.sse import stream_task_events
from task_runtime_clock import Clock

from test_support import schema_validator
from test_support.vectors import records, vector


def test_golden_04_live_lifecycle(
    tmp_path: Path, submission: CreateTaskRequest, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    data = records("04")
    task, run = data["Task"], data["Run"]
    queued, running, opened = (data[f"TaskEvent.{seq}"] for seq in (1, 2, 3))
    question, receipt = data["Intervention"], data["Receipt"]
    idem, conflict = data["IdempotencyReceipt"], data["IdempotencyError"]
    ids = iter([task["task_id"], run["run_id"], question["intervention_id"]])
    monkeypatch.setattr("ancrel_task_runtime.sqlite_store.uuid4", lambda: next(ids))
    key = IdempotencyContext(
        scope_id=idem["scope_id"],
        endpoint=idem["endpoint"],
        idempotency_key=idem["idempotency_key"],
        request_digest=idem["request_digest"],
    )
    # The fixture describes the post-intervention snapshot and doesn't include the task input.
    times = iter(datetime.fromisoformat(x) for x in [task["created_at"], queued["created_at"]])
    with closing(
        SQLiteTaskStore(tmp_path / "vectors.db", clock=lambda: next(times, clock()))
    ) as db:
        db.migrate()
        original = db.create_task(submission, key)
        clock.advance(2)
        assert db.claim_next_run("worker-1", 43)
        clock.advance(1)
        value = db.open_intervention(
            OpenInterventionRequest(
                task_id=task["task_id"],
                run_id=run["run_id"],
                lease_owner=run["lease_owner"],
                fence=1,
                kind=question["kind"],
                target_revision=question["target_revision"],
                prompt=question["prompt"],
                response_schema=question["response_schema"],
                deadline_at=datetime.fromisoformat(question["deadline_at"]),
                correlation_id=opened["correlation_id"],
            )
        )
        head = db.get_task_head(task["task_id"])
        assert head.model_dump(mode="json") == {**task, "input_digest": digest(submission.payload)}
        assert db.get_run(run["run_id"]).model_dump(mode="json") == run
        assert value.model_dump(mode="json") == question
        events = [e.model_dump(mode="json") for e in db.list_events(task["task_id"])]
        assert events == [queued, running, opened]
        assert original.model_dump(mode="json", exclude_defaults=True) == {
            **receipt,
            "state": "queued",
        }
        assert db.create_task(submission, key) == original
        persisted = db.get_receipt(key)
        assert persisted and persisted.http_status == idem["http_status"]
        with pytest.raises(IdempotencyMismatchError) as exc:
            db.create_task(
                submission, key.model_copy(update={"request_digest": conflict["request_digest"]})
            )
        assert exc.value.details == conflict
        validator = schema_validator("rsi-task.v1.json")
        for data in [*events, head, value, original, persisted, exc.value.details]:
            validator.validate(data if isinstance(data, dict) else data.model_dump(mode="json"))


@pytest.mark.asyncio
async def test_golden_05_literal_frames(
    tmp_path: Path,
    store: SQLiteTaskStore,
    clock: Clock,
    submission: CreateTaskRequest,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    data = records("05")
    first, progress, terminal = (
        TaskEvent.model_validate(data[f"TaskEvent.{seq}"], strict=False) for seq in (1, 2, 3)
    )
    ids = iter([first.task_id, first.run_id])
    monkeypatch.setattr("ancrel_task_runtime.sqlite_store.uuid4", lambda: next(ids))
    store.create_task(submission)
    run = store.claim_next_run("worker", 30)
    assert run
    # Import the vector's initial snapshot: its log begins already running, at seq 1.
    with closing(sqlite3.connect(tmp_path / "tasks.db")) as db, db:
        db.execute("DELETE FROM events")
        db.execute("UPDATE tasks SET last_event_seq=1")
        db.execute(
            "INSERT INTO events(task_id,seq,run_id,dedup_key,body) VALUES (?,?,?,?,?)",
            (first.task_id, first.seq, first.run_id, first.dedup_key, first.model_dump_json()),
        )
    clock.advance(1)
    lease = RunLease(task_id=run.task_id, run_id=run.run_id, lease_owner="worker", fence=run.fence)
    connections = vector("05")["connections"]
    (initial,) = [c for c in connections if c["close"] == "disconnect"]
    resumes = [c for c in connections if c["close"] == "terminal"]
    assert len(connections) == 3 and {c["after_seq"] for c in resumes} == {0, 2}
    async with aclosing(
        stream_task_events(
            store,
            run.task_id,
            store.notifier,
            clock=clock,
            after_seq=initial["after_seq"],
            heartbeat_seconds=0.01,
        )
    ) as stream:
        assert [await anext(stream), await anext(stream)] == initial["frames"]
    for target in (progress, terminal):
        clock.advance(1)
        actual = store.append_event(
            TransitionCommand(
                **lease.model_dump(),
                type=target.type,
                status="succeeded" if target.type == "terminal" else None,
                payload=target.payload,
                dedup_key=target.dedup_key,
                correlation_id=target.correlation_id,
            )
        )
        assert actual == target
    for connection in resumes:
        frames = [
            s
            async for s in stream_task_events(
                store,
                run.task_id,
                store.notifier,
                after_seq=connection["after_seq"],
                last_event_id=connection["headers"]["Last-Event-ID"],
                page_size=1,
            )
        ]
        assert frames == connection["frames"]
    assert [s async for s in stream_task_events(store, run.task_id, last_event_id="3")] == []


class DroppedNotifier:
    async def publish(self, task_id: str, seq: int) -> None:
        pass

    async def subscribe(self, task_id: str) -> AsyncIterator[int]:
        await asyncio.Event().wait()
        yield 0


@pytest.mark.asyncio
async def test_external_notifier_observes_only_committed_events(
    tmp_path: Path, submission: CreateTaskRequest
) -> None:
    observed: asyncio.Queue[tuple[str, int]] = asyncio.Queue()

    class Transport(DroppedNotifier):
        async def publish(self, task_id: str, seq: int) -> None:
            await observed.put((task_id, seq))

    with closing(SQLiteTaskStore(tmp_path / "notify.db", notifier=Transport())) as db:
        db.migrate()
        receipt = await asyncio.to_thread(db.create_task, submission)
        assert await asyncio.wait_for(observed.get(), 1) == (receipt.task_id, 1)
        assert db.list_events(receipt.task_id)[0].payload["status"] == "queued"


@pytest.mark.asyncio
async def test_f4_commit_after_heartbeat_with_dropped_notifications(
    store: SQLiteTaskStore, ctx: RunContext, monkeypatch: pytest.MonkeyPatch
) -> None:
    task_id = ctx.lease.task_id
    loop = asyncio.get_running_loop()
    checked = asyncio.Event()
    get_head = store.get_task_head

    def observe_head(key: str) -> TaskRecord:
        head = get_head(key)
        loop.call_soon_threadsafe(checked.set)
        return head

    monkeypatch.setattr(store, "get_task_head", observe_head)
    async with aclosing(
        stream_task_events(
            store,
            task_id,
            DroppedNotifier(),
            after_seq=2,
            heartbeat_seconds=0.02,
            poll_seconds=0.01,
        )
    ) as stream:
        heartbeat = await anext(stream)
        assert heartbeat.startswith("event: heartbeat\n") and "\nid:" not in heartbeat
        checked.clear()

        async def next_event() -> str:
            async for frame in stream:
                if not frame.startswith("event: heartbeat"):
                    return frame
            raise AssertionError("stream ended before progress")

        async with asyncio.timeout(10), asyncio.TaskGroup() as group:
            next_frame = group.create_task(next_event())
            await checked.wait()
            ctx.emit("progress", {"percent": 90})
        assert next_frame.result().startswith("id: 3\nevent: progress")
    ctx.finalize(RunOutcome(status="succeeded", payload={}))
    assert [
        s.splitlines()[:2]
        async for s in stream_task_events(
            store, task_id, DroppedNotifier(), after_seq=1, last_event_id="3"
        )
    ] == [["id: 4", "event: terminal"]]


@pytest.mark.asyncio
async def test_local_notifier_wakes_before_poll_deadline(
    store: SQLiteTaskStore, ctx: RunContext
) -> None:
    task_id = ctx.lease.task_id
    async with aclosing(
        stream_task_events(
            store, task_id, store.notifier, after_seq=2, heartbeat_seconds=0.02, poll_seconds=60
        )
    ) as stream:
        assert (await anext(stream)).startswith("event: heartbeat")
    async with aclosing(store.notifier.subscribe(task_id)) as sub:
        # Enter the subscription on this task before the producer can run.
        async with asyncio.timeout(10), asyncio.TaskGroup() as group:
            group.create_task(asyncio.to_thread(ctx.emit, "progress", {"percent": 10}))
            assert await anext(sub) == 3
