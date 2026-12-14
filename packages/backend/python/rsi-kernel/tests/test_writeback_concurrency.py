import logging
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, nullcontext
from dataclasses import dataclass, field
from statistics import quantiles
from threading import Barrier, Event
from unittest.mock import patch

import pytest
from ancrel_rsi_kernel.errors import RevisionConflictError, WritebackConflictHeldError
from ancrel_rsi_kernel.models import Draft, ExternalRevert
from ancrel_rsi_kernel.ports.commit import ApplyResult
from ancrel_rsi_kernel.storage import digest
from ancrel_rsi_kernel.writeback import WritebackReconciler
from ancrel_task_runtime.models import CreateTaskRequest
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from kernel_fixtures import BASE, CANDIDATE, Services


@dataclass
class RemotePhase:
    name: str
    state: str
    entered: Event = field(default_factory=Event)
    release: Event = field(default_factory=Event)


def report_latency(operation: str, samples: list[float]) -> None:
    # Informational only. The ordering assertions below are independent of latency.
    percentiles = quantiles(samples, n=100, method="inclusive")
    logging.getLogger(__name__).info(
        "%s (ms) p50=%.3f p95=%.3f p99=%.3f max=%.3f",
        operation,
        percentiles[49],
        percentiles[94],
        percentiles[98],
        max(samples),
    )


def exercise_remote_write(host: Services, *, hold_lock_in: str | None = None) -> None:
    preview, ctx = host.preview()
    apply, verify = host.target.apply_conditional, host.target.verify_applied
    phases = (
        RemotePhase("apply", "INTENT"),
        RemotePhase("verify", "INTENT"),
        RemotePhase("settle", "APPLIED"),
    )
    checks = iter(phases[1:])

    def park(phase: RemotePhase) -> None:
        lock = host.db.transaction(write=True) if phase.name == hold_lock_in else nullcontext()
        with lock:
            phase.entered.set()
            assert phase.release.wait(30), f"{phase.name} release watchdog expired"

    def parked_apply(uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        park(phases[0])
        return apply(uri, expected_digest, payload)

    def parked_verify(uri: str, expected_digest: str) -> bool:
        park(next(checks))
        return verify(uri, expected_digest)

    base = host.drafts.initialize("other", {"text": "baseline"})
    draft = host.drafts.open("other", base.revision_id)
    draft_ms: list[float] = []
    heartbeat_ms: list[float] = []
    start = Barrier(2, timeout=10)

    def write_drafts(current: Draft) -> Draft:
        start.wait()
        for _ in range(12):
            before = time.perf_counter()
            current, _ = host.drafts.update(
                current.draft_id,
                {"text": str(current.draft_revision)},
                base_revision=base.revision_id,
                expected_draft_revision=current.draft_revision,
            )
            draft_ms.append((time.perf_counter() - before) * 1000)
        return current

    with closing(SQLiteTaskStore(host.db.path)) as tasks:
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
        run = tasks.claim_next_run("worker", 120)
        assert run

        def heartbeats() -> None:
            start.wait()
            for _ in range(12):
                before = time.perf_counter()
                assert tasks.renew_lease(run.run_id, "worker", run.fence, 120)
                heartbeat_ms.append((time.perf_counter() - before) * 1000)

        with (
            ThreadPoolExecutor(4) as pool,
            patch.object(host.target, "apply_conditional", parked_apply),
            patch.object(host.target, "verify_applied", parked_verify),
        ):
            publish = pool.submit(
                host.previews.submit, preview, material=CANDIDATE, ctx=ctx, reason="reviewed"
            )
            try:
                for phase in phases:
                    assert phase.entered.wait(10), f"never entered {phase.name}"
                    assert host.journal.get(preview).state == phase.state
                    assert host.drafts.accepted("demo").revision_id == ctx.base_revision
                    if phase.name == "apply":
                        recovery = pool.submit(WritebackReconciler(host.journal).reconcile, preview)
                    if phase.name == hold_lock_in:
                        # Negative control only: report SQLITE_BUSY immediately on the real lease.
                        tasks._db.execute("PRAGMA busy_timeout=0")
                    writes = pool.submit(write_drafts, draft)
                    renewals = pool.submit(heartbeats)
                    try:
                        renewals.result(timeout=10)
                        updated = writes.result(timeout=10)
                    except (TimeoutError, sqlite3.OperationalError) as exc:
                        raise AssertionError(f"writes blocked during {phase.name}") from exc
                    assert updated.draft_revision == draft.draft_revision + 12
                    draft = updated
                    assert not phase.release.is_set() and not publish.done() and not recovery.done()
                    phase.release.set()
            finally:
                for phase in phases:
                    phase.release.set()
            receipt = publish.result(timeout=10)
            (entry,) = recovery.result(timeout=10)
            assert entry == host.journal.get(preview)
            assert entry.state == "COMMITTED" and entry.journal_id == receipt.journal_id
            assert entry.observed_target_digest == digest(CANDIDATE)
            assert not WritebackReconciler(host.journal).reconcile()
            head = host.drafts.accepted("demo")
            assert (
                head.revision_id == receipt.revision_id
                and head.parent_revision == ctx.base_revision
            )
            assert (
                head.artifact.sha256 == digest(host.target.path.read_bytes()) == digest(CANDIDATE)
            )
    report_latency("draft", draft_ms)
    report_latency("heartbeat", heartbeat_ms)


def test_remote_write_allows_draft_writes_and_task_heartbeats(host: Services) -> None:
    exercise_remote_write(host)


@pytest.mark.parametrize("phase", ["apply", "verify", "settle"])
def test_remote_write_detects_held_sqlite_lock(host: Services, phase: str) -> None:
    with pytest.raises(AssertionError, match=f"writes blocked during {phase}") as blocked:
        exercise_remote_write(host, hold_lock_in=phase)
    cause = blocked.value.__cause__
    assert (
        isinstance(cause, sqlite3.OperationalError)
        and cause.sqlite_errorcode == sqlite3.SQLITE_BUSY
    )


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
