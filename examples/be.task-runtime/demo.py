"""Run from the repository root with uv run --project packages/backend/python python <script>."""

import asyncio
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_task_runtime.context import RunContext
from ancrel_task_runtime.models import CreateTaskRequest, IdempotencyContext, RunLease, RunOutcome
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore, digest
from ancrel_task_runtime.sse import stream_task_events


async def demo(store: SQLiteTaskStore) -> None:
    store.migrate()
    req = CreateTaskRequest(
        scope_id="demo",
        task_type="summarize",
        payload={"words": 20},
        created_by="editor",
        trace_id="trace-demo",
    )
    key = IdempotencyContext(
        scope_id=req.scope_id,
        endpoint="submit",
        idempotency_key="demo-1",
        request_digest=digest(req.model_dump(exclude={"trace_id"})),
    )
    receipt = store.create_task(req, key)
    print("submit", receipt.state)
    run = store.claim_next_run("worker", 30, ["summarize"])
    assert run is not None and run.lease_owner is not None
    lease = RunLease(
        task_id=run.task_id, run_id=run.run_id, fence=run.fence, lease_owner=run.lease_owner
    )
    print("claim", run.status, "fence", lease.fence)
    print("heartbeat", store.renew_lease(run.run_id, lease.lease_owner, lease.fence, 30))
    ctx = RunContext(store, lease)
    ctx.emit("progress", {"percent": 50})
    ctx.finalize(RunOutcome(status="succeeded", payload={"words": 20}))

    # The client dispatched seq 2 just before disconnecting.
    async for frame in stream_task_events(
        store, run.task_id, store.notifier, after_seq=1, last_event_id="2"
    ):
        print("resume", *frame.splitlines()[:2])
    replay = store.create_task(req, key)
    print("original receipt", replay == receipt, replay.state)


if __name__ == "__main__":
    with (
        TemporaryDirectory() as directory,
        closing(SQLiteTaskStore(Path(directory) / "demo.db")) as db,
    ):
        asyncio.run(demo(db))
