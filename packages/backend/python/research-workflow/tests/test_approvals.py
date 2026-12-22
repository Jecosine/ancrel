"""Semantic approval invalidation, dual-signature handoff idempotency, and publish denial tests."""

from __future__ import annotations

from pathlib import Path

import pytest
from ancrel_research_workflow.approvals import (
    ApprovalSubject,
    forbid_research_publish,
    issue_approval,
    record_grant,
    submit_proposal_intake,
    verify_approval,
)
from ancrel_research_workflow.errors import (
    ApprovalInvalidError,
    CapabilityDeniedError,
    IdempotencyDriftError,
)
from ancrel_research_workflow.models import Budget, DecisionReceipt, TargetProposal, digest_value
from ancrel_research_workflow.store import WorkflowStore

H1 = "a" * 64
H2 = "b" * 64
NOW = "2026-12-22T01:30:00.000000Z"
EXP = "2027-01-01T00:00:00.000000Z"


def _setup(tmp_path: Path) -> WorkflowStore:
    store = WorkflowStore(tmp_path / "tasks.sqlite3")
    store.migrate(check_task_runtime=False)
    with store.write_tx() as (conn, _):
        conn.execute(
            """
            INSERT INTO wf_root (
                root_id, scope_id, mission_id, mission_version, active_branch_id,
                paused, pause_generation, auth_version, next_seq, admissions_frozen,
                policy_digest, created_at, updated_at
            ) VALUES ('r1', 'scope-1', 'm1', 1, 'b1', 0, 1, 1, 1, 0, ?, ?, ?)
            """,
            (H1, NOW, NOW),
        )
        record_grant(
            conn, root_id="r1", principal="lead", role="owner", action="probe.run", now_iso=NOW
        )
        record_grant(
            conn, root_id="r1", principal="worker", role="runner", action="probe.run", now_iso=NOW
        )
    return store


def _subject(**overrides: object) -> ApprovalSubject:
    base = dict(
        scope_id="scope-1",
        root_id="r1",
        mission_id="m1",
        mission_version=1,
        branch_id="b1",
        action="probe.run",
        subject_digest=H1,
        plan_digest=H1,
        sample_digest=H1,
        eval_digest=H1,
        policy_digest=H1,
        baseline_revision="rev-1",
        lock_digest=H1,
        preference_snapshot_digest=H1,
        authorized_vector=Budget(calls=216),
        actor="lead",
        role="owner",
        grantee="worker",
        auth_version=1,
        expires_at=EXP,
    )
    base.update(overrides)
    return ApprovalSubject(**base)  # type: ignore[arg-type]


def _receipt(
    subj: ApprovalSubject, *, actor: str | None = None, receipt_id: str = "rcpt-1"
) -> DecisionReceipt:
    return DecisionReceipt(
        kind="DecisionReceipt",
        root_id=subj.root_id,
        mission_id=subj.mission_id,
        mission_version=subj.mission_version,
        branch_id=subj.branch_id,
        receipt_id=receipt_id,
        action=subj.action,
        decision="approved",
        actor=actor or subj.actor,
        role=subj.role,
        subject_digest=subj.subject_digest,
        semantic_digest=subj.semantic_digest(),
        auth_version=subj.auth_version,
        pause_generation=1,
        lock_digest=subj.lock_digest,
        idempotency_key=f"idem-{receipt_id}",
        reason="approved for bounded probe",
        issued_at=NOW,
        expires_at=EXP,
        target_task_id=None,
    )


@pytest.mark.parametrize(
    "changed_field,new_value",
    [
        ("sample_digest", H2),
        ("eval_digest", H2),
        ("policy_digest", H2),
        ("plan_digest", H2),
        ("baseline_revision", "rev-2"),
        ("preference_snapshot_digest", H2),
    ],
)
def test_semantic_digest_change_invalidates_approval(
    tmp_path: Path, changed_field: str, new_value: object
) -> None:
    store = _setup(tmp_path)
    subj = _subject()
    with store.write_tx() as (conn, _):
        issue_approval(
            conn, approval_id="appr-1", subject=subj, receipt=_receipt(subj), now_iso=NOW
        )
        # Unchanged subject passes
        verify_approval(conn, approval_id="appr-1", expected_subject=subj, now_iso=NOW)
        # Any semantic mutation fails closed
        drifted = _subject(**{changed_field: new_value})
        with pytest.raises(ApprovalInvalidError, match="semantic binding mismatch"):
            verify_approval(conn, approval_id="appr-1", expected_subject=drifted, now_iso=NOW)
    store.close()


def test_bp005_dual_signature_handoff_idempotency_and_drift_reject(tmp_path: Path) -> None:
    store = _setup(tmp_path)
    prop = TargetProposal(
        kind="TargetProposal",
        root_id="r1",
        mission_id="m1",
        mission_version=1,
        branch_id="b1",
        proposal_id="prop-1",
        brief_digest=H1,
        objective="improve threshold",
        baseline_revision="base-v0.9.0",
        write_scope=("module.py",),
        sample_digest=H1,
        eval_digest=H1,
        policy_digest=H1,
        plan_digest=H1,
        gate_version="gate-v1.0",
        independent_review_digest=H1,
        requested_cap=Budget(calls=216),
        recovery_ref="rev-0",
        target_owner="target-lead",
        eval_owner="eval-lead",
    )
    prop_digest = digest_value(prop)
    s_target = _subject(
        action="proposal.submit",
        subject_digest=prop_digest,
        actor="target-lead",
        role="target_owner",
    )
    s_eval = _subject(
        action="proposal.submit", subject_digest=prop_digest, actor="eval-lead", role="eval_owner"
    )
    r_target = _receipt(s_target, receipt_id="rcpt-target")
    r_eval = _receipt(s_eval, receipt_id="rcpt-eval")

    with store.write_tx() as (conn, _):
        # Single signer MUST be rejected
        with pytest.raises(ApprovalInvalidError, match="two distinct principals"):
            submit_proposal_intake(
                conn,
                scope_id="scope-1",
                proposal=prop,
                target_owner_receipt=r_target,
                eval_owner_receipt=r_target,
                target_task_id="task-1",
                now_iso=NOW,
            )

        rec1, created1 = submit_proposal_intake(
            conn,
            scope_id="scope-1",
            proposal=prop,
            target_owner_receipt=r_target,
            eval_owner_receipt=r_eval,
            target_task_id="task-1",
            now_iso=NOW,
        )
        assert created1 is True
        assert rec1.decision == "accepted"

        # Identical retry returns exact same receipt without duplicate task
        rec2, created2 = submit_proposal_intake(
            conn,
            scope_id="scope-1",
            proposal=prop,
            target_owner_receipt=r_target,
            eval_owner_receipt=r_eval,
            target_task_id="task-2",
            now_iso=NOW,
        )
        assert created2 is False
        assert rec2.receipt_id == rec1.receipt_id
        assert rec2.target_task_id == "task-1"

        # Same intake key with drifted approval receipt ID rejects
        r_eval_drifted = _receipt(s_eval, receipt_id="rcpt-eval-drifted")
        with pytest.raises(IdempotencyDriftError):
            submit_proposal_intake(
                conn,
                scope_id="scope-1",
                proposal=prop,
                target_owner_receipt=r_target,
                eval_owner_receipt=r_eval_drifted,
                target_task_id="task-3",
                now_iso=NOW,
            )
    store.close()


@pytest.mark.parametrize("verb", ["release.publish", "RELEASE.PUBLISH", "publish", "paper.publish"])
def test_research_identity_unconditionally_denied_publish(verb: str) -> None:
    with pytest.raises(CapabilityDeniedError):
        forbid_research_publish(verb)
