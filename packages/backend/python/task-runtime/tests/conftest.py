from collections.abc import Iterator
from pathlib import Path

import pytest
from ancrel_task_runtime.context import RunContext
from ancrel_task_runtime.models import CreateTaskRequest, IdempotencyContext, RunLease
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore, digest
from task_runtime_clock import Clock


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def store(tmp_path: Path, clock: Clock) -> Iterator[SQLiteTaskStore]:
    db = SQLiteTaskStore(tmp_path / "tasks.db", clock=clock)
    db.migrate()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture
def submission() -> CreateTaskRequest:
    return CreateTaskRequest(
        scope_id="demo",
        task_type="evaluate",
        payload={"input": "sample"},
        created_by="editor",
        trace_id="trace-1",
    )


@pytest.fixture
def key(submission: CreateTaskRequest) -> IdempotencyContext:
    return IdempotencyContext(
        scope_id="demo",
        endpoint="eval.run",
        idempotency_key="start-1",
        request_digest=digest(submission.payload),
    )


@pytest.fixture
def ctx(store: SQLiteTaskStore, submission: CreateTaskRequest) -> RunContext:
    receipt = store.create_task(submission)
    run = store.claim_next_run("worker-1", 30)
    assert run and run.task_id == receipt.task_id
    return RunContext(
        store,
        RunLease(task_id=run.task_id, run_id=run.run_id, lease_owner="worker-1", fence=run.fence),
    )
