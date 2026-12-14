import multiprocessing
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import pytest
from ancrel_rsi_kernel.errors import (
    CapabilityUnauthorizedError,
    HumanApprovalRequiredError,
    PreviewExpiredError,
    RevisionConflictError,
    UnverifiedReleaseBlockedError,
    WritebackConflictHeldError,
)
from ancrel_rsi_kernel.evaluation import VersionedApprovalPolicy
from ancrel_rsi_kernel.models import (
    ApprovalPolicyConfig,
    CommandContext,
    ExternalRevert,
    InternalRollback,
    Verdict,
)
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.storage import digest
from ancrel_rsi_kernel.writeback import WritebackReconciler
from kernel_fixtures import BASE, CANDIDATE, Services

from test_support.vectors import records


def test_f2_expiry_and_successful_replay(host: Services) -> None:
    clock = datetime.now(UTC)
    host.journal.clock = lambda: clock
    host.previews = ReleasePreviewManager(host.journal, ttl_seconds=1)
    pid, ctx = host.preview()
    clock += timedelta(seconds=1)
    with pytest.raises(PreviewExpiredError) as error:
        host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="reviewed")
    assert error.value.http_status == 409
    assert host.target.path.read_bytes() == BASE
    pid, ctx = host.preview()
    receipt = host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="reviewed")
    assert host.journal.get(pid).state == "COMMITTED"
    clock += timedelta(days=5)
    host.target.path.write_bytes(b"new external material")
    assert host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="replay") == receipt
    assert host.target.path.read_bytes() == b"new external material"


@pytest.mark.parametrize("drift", ["material", "target", "base", "actor"])
def test_preview_preconditions(host: Services, drift: str) -> None:
    pid, ctx = host.preview()
    material = CANDIDATE
    if drift == "target":
        host.target.path.write_bytes(b"external")
    elif drift == "material":
        material = b"changed"
    elif drift == "base":
        ctx = ctx.model_copy(update={"base_revision": "wrong"})
    else:
        ctx = ctx.model_copy(update={"actor": "agent:writer"})
    with pytest.raises((RevisionConflictError, HumanApprovalRequiredError)):
        host.previews.submit(pid, material=material, ctx=ctx, reason="reviewed")
    assert host.target.path.read_bytes() == (b"external" if drift == "target" else BASE)


@pytest.mark.parametrize("verdict", ["not_evaluated", "untrusted"])
@pytest.mark.parametrize(
    ("allow", "ack", "success"),
    [(False, False, False), (False, True, False), (True, False, False), (True, True, True)],
)
def test_f7_versioned_policy(
    host: Services, verdict: Verdict, allow: bool, ack: bool, success: bool
) -> None:
    config = ApprovalPolicyConfig(
        policy_version="review-1",
        allow_unverified_with_ack=allow,
        min_coverage=0,
        max_failed_cases=0,
    )
    host.previews = ReleasePreviewManager(host.journal, VersionedApprovalPolicy(config))
    pid, ctx = host.preview(verdict)
    if success:
        host.previews.submit(
            pid, material=CANDIDATE, ctx=ctx, ack_unverified=ack, reason="reviewed"
        )
        approval = host.journal.approval(pid)
        assert approval.actor == approval.unverified_acknowledged_by == ctx.actor
        assert approval.policy_version == config.policy_version
    else:
        with pytest.raises(UnverifiedReleaseBlockedError):
            host.previews.submit(
                pid, material=CANDIDATE, ctx=ctx, ack_unverified=ack, reason="reviewed"
            )
        assert host.target.path.read_bytes() == BASE


@pytest.mark.parametrize("verdict", ["failed", "not_evaluated", "untrusted"])
def test_default_policy(host: Services, verdict: Verdict) -> None:
    pid, ctx = host.preview(verdict)
    with pytest.raises(UnverifiedReleaseBlockedError):
        host.previews.submit(
            pid, material=CANDIDATE, ctx=ctx, reason="reviewed", ack_unverified=True
        )


def crash_after_apply(path: Path, preview_id: str, raw_ctx: str, phase: str) -> None:
    restarted = Services(path, crash=phase == "INTENT")
    with patch.object(restarted.journal, "_settle", side_effect=lambda *a, **kw: os._exit(19)):
        restarted.previews.submit(
            preview_id,
            material=CANDIDATE,
            ctx=CommandContext.model_validate_json(raw_ctx),
            reason="reviewed",
        )


@pytest.mark.parametrize("third_party", [False, True])
@pytest.mark.parametrize("phase", ["INTENT", "APPLIED"])
def test_f6_process_death_before_db_commit(
    host: Services, tmp_path: Path, third_party: bool, phase: str
) -> None:
    pid, ctx = host.preview()
    process = multiprocessing.get_context("spawn").Process(
        target=crash_after_apply, args=(tmp_path, pid, ctx.model_dump_json(), phase)
    )
    process.start()
    process.join(15)
    assert process.exitcode == 19
    assert host.target.path.read_bytes() == CANDIDATE
    reopened = Services(tmp_path)
    pending = reopened.journal.get(pid)
    data = records("08")
    intent = data["WritebackJournalEntry.INTENT"]
    applied = data["WritebackJournalEntry.APPLIED"]
    recovered = data["WritebackJournalEntry.RECONCILED"]
    held = data["WritebackJournalEntry.CONFLICT_HELD"]
    assert pending.state == phase
    assert pending.observed_target_digest == (
        applied["observed_target_digest"] if phase == "APPLIED" else None
    )
    assert pending.pre_target_digest == intent["pre_target_digest"]
    assert pending.post_target_digest == intent["post_target_digest"]
    external = b"third-party edit"
    if third_party:
        reopened.target.path.write_bytes(external)
    (entry,) = WritebackReconciler(reopened.journal).reconcile()
    if third_party:
        assert entry.state == held["state"]
        assert entry.observed_target_digest == digest(external)
        assert reopened.target.path.read_bytes() == external
        with pytest.raises(WritebackConflictHeldError):
            reopened.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="replay")
        assert reopened.drafts.accepted("demo").revision_id == ctx.base_revision
    else:
        assert entry.state == recovered["state"]
        assert entry.observed_target_digest == pending.post_target_digest
        receipt = reopened.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="replay")
        assert reopened.drafts.accepted("demo").revision_id == receipt.revision_id
    assert WritebackReconciler(reopened.journal).reconcile(pid) == [entry]


def test_internal_rollback_external_revert_independent(host: Services) -> None:
    pid, ctx = host.preview()
    receipt = host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="reviewed")
    rollback = InternalRollback(
        kind="internal_rollback",
        release_id=receipt.release_id,
        actor=ctx.actor,
        base_revision=receipt.revision_id,
    )
    restored = host.journal.rollback_internal(rollback, ctx)
    assert restored.parent_revision == receipt.revision_id
    assert restored.revision_id not in (receipt.revision_id, ctx.base_revision)
    assert host.artifacts.read(restored.artifact) == BASE
    assert host.target.path.read_bytes() == CANDIDATE
    revert = ExternalRevert(
        kind="external_revert",
        release_id=receipt.release_id,
        actor=ctx.actor,
        target_uri="summaries/current.txt",
        expected_target_digest=digest(CANDIDATE),
    )
    with pytest.raises(CapabilityUnauthorizedError):
        host.journal.revert_external(revert, BASE, ctx)
    external = ctx.model_copy(update={"capabilities": ["human", "release.revert_external"]})
    with pytest.raises(RevisionConflictError):
        host.journal.revert_external(revert, b"wrong previous material", external)
    host.target.path.write_bytes(b"third-party")
    with pytest.raises(RevisionConflictError):
        host.journal.revert_external(revert, BASE, external)
    assert host.target.path.read_bytes() == b"third-party"
    host.target.path.write_bytes(CANDIDATE)
    assert host.journal.revert_external(revert, BASE, external).post_digest == digest(BASE)
    assert host.target.path.read_bytes() == BASE
    assert host.drafts.accepted("demo") == restored


def test_unapplied_intent_closes_without_a_receipt(host: Services) -> None:
    pid, ctx = host.preview()
    with patch.object(host.target, "apply_conditional", side_effect=OSError("unavailable")):
        with pytest.raises(OSError):
            host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="reviewed")
    (entry,) = WritebackReconciler(host.journal).reconcile()
    assert entry.state == "RECONCILED" and entry.observed_target_digest == entry.pre_target_digest
    assert host.drafts.accepted("demo").revision_id == ctx.base_revision
    with pytest.raises(WritebackConflictHeldError):
        host.previews.submit(pid, material=CANDIDATE, ctx=ctx, reason="replay")
    fresh, ctx = host.preview()
    receipt = host.previews.submit(fresh, material=CANDIDATE, ctx=ctx, reason="reviewed")
    assert host.drafts.accepted("demo").revision_id == receipt.revision_id


def test_preview_pins_vector07_material_diff_evaluation_and_target(host: Services) -> None:
    pid, _ = host.preview("untrusted")
    preview = host.previews.get(pid).model_dump(mode="json")
    reference = records("07")["ReleasePreview"]
    for key in (
        "scope_id",
        "material_sha256",
        "eval_run_id",
        "eval_verdict",
        "eval_verdict_digest",
        "diff_digest",
        "target_uri",
        "target_pre_sha256",
        "requires_unverified_ack",
    ):
        assert preview[key] == reference[key]
