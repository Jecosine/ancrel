import time
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import patch

import pytest
from ancrel_rsi_kernel.errors import RevisionConflictError, WritebackConflictHeldError
from ancrel_rsi_kernel.models import ExternalRevert
from ancrel_rsi_kernel.ports.commit import ApplyResult
from ancrel_rsi_kernel.storage import digest
from ancrel_rsi_kernel.writeback import WritebackReconciler
from ancrel_task_runtime.models import CreateTaskRequest
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from conftest import BASE, CANDIDATE, Services


def test_remote_write_allows_draft_writes_and_task_heartbeats(host: Services) -> None:
    preview, ctx = host.preview()
    events = [Event(), Event()]
    apply, verify = host.target.apply_conditional, host.target.verify_applied

    def slow_apply(uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        events[0].set()
        time.sleep(0.5)
        return apply(uri, expected_digest, payload)

    def slow_verify(uri: str, expected_digest: str) -> bool:
        events[1].set()
        time.sleep(0.5)
        return verify(uri, expected_digest)

    base = host.drafts.initialize("other", {"text": "baseline"})
    draft = host.drafts.open("other", base.revision_id)
    tasks = SQLiteTaskStore(host.db.path)
    try:
        tasks.migrate()
        tasks.create_task(
            CreateTaskRequest(
                scope_id="other",
                task_type="evaluate",
                created_by="operator",
                trace_id="t",
                payload={},
            )
        )
        run = tasks.claim_next_run("worker", 10)
        assert run
        draft_ms, heartbeat_ms = [], []
        with (
            ThreadPoolExecutor(2) as pool,
            patch.object(host.target, "apply_conditional", slow_apply),
            patch.object(host.target, "verify_applied", slow_verify),
        ):
            publish = pool.submit(
                host.previews.submit, preview, material=CANDIDATE, ctx=ctx, reason="reviewed"
            )
            for phase, started in enumerate(events):
                assert started.wait(3)
                if phase == 0:
                    recovery = pool.submit(WritebackReconciler(host.journal).reconcile, preview)
                for _ in range(12):
                    t0 = time.perf_counter()
                    draft, _change = host.drafts.update(
                        draft.draft_id,
                        {"text": str(draft.draft_revision)},
                        base_revision=base.revision_id,
                        expected_draft_revision=draft.draft_revision,
                    )
                    t1 = time.perf_counter()
                    assert tasks.renew_lease(run.run_id, "worker", run.fence, 10)
                    t2 = time.perf_counter()
                    draft_ms.append((t1 - t0) * 1000)
                    heartbeat_ms.append((t2 - t1) * 1000)
                    time.sleep(0.005)
            assert recovery.result()[0].state == "COMMITTED"
            assert publish.result().revision_id == host.drafts.accepted("demo").revision_id
        print(
            f"24 samples each: draft max {max(draft_ms):.3f} ms, "
            f"heartbeat max {max(heartbeat_ms):.3f} ms"
        )
        assert max(draft_ms) < 50 and max(heartbeat_ms) < 50
    finally:
        tasks.close()


def test_revert_reserves_target_and_recovers_lost_ack(host: Services) -> None:
    pid, ctx = host.preview()
    release = host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="reviewed")
    next_pid, next_ctx = host.preview()
    request = ExternalRevert(
        kind="external_revert",
        release_id=release.release_id,
        actor=ctx.actor,
        target_uri="summaries/current.txt",
        expected_target_digest=digest(CANDIDATE),
    )
    external = ctx.model_copy(update={"capabilities": ["human", "release.revert_external"]})
    revert = host.target.revert_external
    started, resume = Event(), Event()

    def lose_ack(req: ExternalRevert, previous: bytes) -> ApplyResult:
        started.set()
        assert resume.wait(3)
        revert(req, previous)
        raise OSError("lost acknowledgement")

    with ThreadPoolExecutor(1) as pool, patch.object(host.target, "revert_external", lose_ack):
        future = pool.submit(host.journal.revert_external, request, BASE, external)
        try:
            assert started.wait(2)
            with pytest.raises(WritebackConflictHeldError):
                host.previews.submit(next_pid, material=CANDIDATE, ctx=next_ctx, reason="reviewed")
        finally:
            resume.set()
        with pytest.raises(OSError):
            future.result()
    WritebackReconciler(host.journal).reconcile()
    host.target.path.write_bytes(b"subsequent third-party edit")
    assert host.journal.revert_external(request, BASE, external).post_digest == digest(BASE)
    assert host.target.path.read_bytes() == b"subsequent third-party edit"
    with pytest.raises(RevisionConflictError):
        host.journal.revert_external(request, b"unapproved", external)
