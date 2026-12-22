"""Semantic approval binding, invalidation, dual-signature handoff intake, and publish denial."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass

from ancrel_task_runtime.models import Sha256

from .errors import (
    ApprovalInvalidError,
    CapabilityDeniedError,
    IdempotencyDriftError,
)
from .models import (
    Budget,
    DecisionAction,
    DecisionReceipt,
    TargetProposal,
    canonical_json,
    digest_value,
)

FORBIDDEN_RESEARCH_VERBS = frozenset(
    {
        "release.publish",
        "publish",
        "release:publish",
        "release_publish",
    }
)


def forbid_research_publish(verb: str) -> None:
    """Unconditionally deny release.publish to research identities."""
    normalized = verb.strip().lower()
    if normalized in FORBIDDEN_RESEARCH_VERBS or normalized.endswith(".publish"):
        raise CapabilityDeniedError(f"Research identities are unconditionally denied {verb!r}")


@dataclass(frozen=True)
class ApprovalSubject:
    scope_id: str
    root_id: str
    mission_id: str
    mission_version: int
    branch_id: str
    action: DecisionAction
    subject_digest: Sha256
    plan_digest: Sha256 | None
    sample_digest: Sha256 | None
    eval_digest: Sha256 | None
    policy_digest: Sha256 | None
    baseline_revision: str | None
    lock_digest: Sha256
    preference_snapshot_digest: Sha256 | None
    authorized_vector: Budget | None
    actor: str
    role: str
    grantee: str
    auth_version: int
    expires_at: str

    def to_dict(self) -> dict[str, object]:
        return {
            "scope_id": self.scope_id,
            "root_id": self.root_id,
            "mission_id": self.mission_id,
            "mission_version": self.mission_version,
            "branch_id": self.branch_id,
            "action": self.action,
            "subject_digest": self.subject_digest,
            "plan_digest": self.plan_digest,
            "sample_digest": self.sample_digest,
            "eval_digest": self.eval_digest,
            "policy_digest": self.policy_digest,
            "baseline_revision": self.baseline_revision,
            "lock_digest": self.lock_digest,
            "preference_snapshot_digest": self.preference_snapshot_digest,
            "authorized_vector": (
                self.authorized_vector.as_dict() if self.authorized_vector is not None else None
            ),
            "actor": self.actor,
            "role": self.role,
            "grantee": self.grantee,
            "auth_version": self.auth_version,
            "expires_at": self.expires_at,
        }

    def semantic_digest(self) -> Sha256:
        return digest_value(self.to_dict())


def record_grant(
    conn: sqlite3.Connection,
    *,
    root_id: str,
    principal: str,
    role: str,
    action: str,
    now_iso: str,
    expires_at: str | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO wf_grant (root_id, principal, role, action, expires_at, revoked, granted_at)
        VALUES (?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(root_id, principal, role, action) DO UPDATE
        SET expires_at = excluded.expires_at, revoked = 0, granted_at = excluded.granted_at
        """,
        (root_id, principal, role, action, expires_at, now_iso),
    )


def assert_live_grant(
    conn: sqlite3.Connection,
    *,
    root_id: str,
    principal: str,
    role: str | None,
    action: str,
    now_iso: str,
) -> None:
    forbid_research_publish(action)
    if role is not None:
        row = conn.execute(
            """
            SELECT expires_at, revoked FROM wf_grant
            WHERE root_id = ? AND principal = ? AND role = ? AND action = ?
            """,
            (root_id, principal, role, action),
        ).fetchone()
    else:
        row = conn.execute(
            """
            SELECT expires_at, revoked FROM wf_grant
            WHERE root_id = ? AND principal = ? AND action = ? AND revoked = 0
            LIMIT 1
            """,
            (root_id, principal, action),
        ).fetchone()
    if row is None or int(row["revoked"]) == 1:
        raise CapabilityDeniedError(
            f"No live grant for principal={principal!r} role={role!r} action={action!r}"
        )
    if row["expires_at"] is not None and str(row["expires_at"]) <= now_iso:
        raise CapabilityDeniedError(f"Grant expired for principal={principal!r} action={action!r}")


def issue_approval(
    conn: sqlite3.Connection,
    *,
    approval_id: str,
    subject: ApprovalSubject,
    receipt: DecisionReceipt,
    now_iso: str,
) -> Sha256:
    """Persist an approved semantic DecisionReceipt bound to exact subject digests."""
    forbid_research_publish(subject.action)
    assert_live_grant(
        conn,
        root_id=subject.root_id,
        principal=subject.actor,
        role=subject.role,
        action=subject.action,
        now_iso=now_iso,
    )
    sem = subject.semantic_digest()
    if receipt.semantic_digest != sem or receipt.subject_digest != subject.subject_digest:
        raise ApprovalInvalidError("DecisionReceipt digests do not match ApprovalSubject")
    if receipt.decision != "approved":
        raise ApprovalInvalidError(
            "Only 'approved' DecisionReceipt can be registered as an approval"
        )
    conn.execute(
        """
        INSERT INTO wf_approval (
            approval_id, root_id, branch_id, action, actor, role, grantee,
            auth_version, subject_digest, semantic_digest, subject_json, receipt_json,
            expires_at, issued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            approval_id,
            subject.root_id,
            subject.branch_id,
            subject.action,
            subject.actor,
            subject.role,
            subject.grantee,
            subject.auth_version,
            subject.subject_digest,
            sem,
            canonical_json(subject.to_dict()),
            canonical_json(receipt.model_dump(mode="json", exclude_unset=True)),
            subject.expires_at,
            now_iso,
        ),
    )
    return sem


def verify_approval(
    conn: sqlite3.Connection,
    *,
    approval_id: str,
    expected_subject: ApprovalSubject,
    now_iso: str,
    require_unconsumed: bool = True,
) -> None:
    """Recompute semantic digest; verify approval is live, unexpired, and unconsumed."""
    forbid_research_publish(expected_subject.action)
    row = conn.execute(
        """
        SELECT root_id, branch_id, action, actor, role, grantee, auth_version,
               subject_digest, semantic_digest, expires_at
        FROM wf_approval WHERE approval_id = ?
        """,
        (approval_id,),
    ).fetchone()
    if row is None:
        raise ApprovalInvalidError(f"Approval {approval_id!r} does not exist")

    inv = conn.execute(
        "SELECT reason FROM wf_approval_invalidation WHERE approval_id = ?",
        (approval_id,),
    ).fetchone()
    if inv is not None:
        raise ApprovalInvalidError(f"Approval {approval_id!r} was invalidated: {inv['reason']}")

    if require_unconsumed:
        cons = conn.execute(
            "SELECT consumer_id FROM wf_approval_consumption WHERE approval_id = ?",
            (approval_id,),
        ).fetchone()
        if cons is not None:
            raise ApprovalInvalidError(
                f"Approval {approval_id!r} already consumed by {cons['consumer_id']!r}"
            )

    if str(row["expires_at"]) <= now_iso:
        raise ApprovalInvalidError(f"Approval {approval_id!r} expired at {row['expires_at']}")

    expected_sem = expected_subject.semantic_digest()
    if (
        row["root_id"] != expected_subject.root_id
        or row["branch_id"] != expected_subject.branch_id
        or row["action"] != expected_subject.action
        or int(row["auth_version"]) != expected_subject.auth_version
        or row["subject_digest"] != expected_subject.subject_digest
        or row["semantic_digest"] != expected_sem
    ):
        raise ApprovalInvalidError(
            f"Approval {approval_id!r} semantic binding mismatch (input/digest/version changed)"
        )

    assert_live_grant(
        conn,
        root_id=expected_subject.root_id,
        principal=str(row["actor"]),
        role=str(row["role"]),
        action=expected_subject.action,
        now_iso=now_iso,
    )
    assert_live_grant(
        conn,
        root_id=expected_subject.root_id,
        principal=str(row["grantee"]),
        role=None,
        action=expected_subject.action,
        now_iso=now_iso,
    )


def consume_approval(
    conn: sqlite3.Connection,
    *,
    approval_id: str,
    consumer_id: str,
    now_iso: str,
) -> None:
    cur = conn.execute(
        """
        INSERT OR IGNORE INTO wf_approval_consumption (approval_id, consumer_id, consumed_at)
        VALUES (?, ?, ?)
        """,
        (approval_id, consumer_id, now_iso),
    )
    if cur.rowcount != 1:
        raise ApprovalInvalidError(f"Approval {approval_id!r} already consumed")


def invalidate_approvals_for_root(
    conn: sqlite3.Connection,
    *,
    root_id: str,
    auth_version: int,
    reason: str,
    now_iso: str,
    cause_digest: Sha256 | None = None,
) -> int:
    rows = conn.execute(
        "SELECT approval_id FROM wf_approval WHERE root_id = ? AND auth_version = ?",
        (root_id, auth_version),
    ).fetchall()
    count = 0
    for r in rows:
        cur = conn.execute(
            """
            INSERT OR IGNORE INTO wf_approval_invalidation (
                approval_id, cause_digest, reason, invalidated_at
            ) VALUES (?, ?, ?, ?)
            """,
            (r["approval_id"], cause_digest, reason, now_iso),
        )
        count += cur.rowcount
    return count


def intake_key(proposal: TargetProposal) -> Sha256:
    """H([mission_id, mission_version, H(TargetProposal), baseline_revision, gate_version])."""
    return digest_value(
        [
            proposal.mission_id,
            proposal.mission_version,
            digest_value(proposal),
            proposal.baseline_revision,
            proposal.gate_version,
        ]
    )


def submit_proposal_intake(
    conn: sqlite3.Connection,
    *,
    scope_id: str,
    proposal: TargetProposal,
    target_owner_receipt: DecisionReceipt,
    eval_owner_receipt: DecisionReceipt,
    target_task_id: str,
    now_iso: str,
) -> tuple[DecisionReceipt, bool]:
    """Dual-signature TargetProposal intake. Returns (receipt, created_new)."""
    # Require two distinct principals for target_owner and eval_owner
    if target_owner_receipt.actor == eval_owner_receipt.actor:
        raise ApprovalInvalidError(
            "Proposal intake requires two distinct principals (target_owner != eval_owner)"
        )
    if target_owner_receipt.actor != proposal.target_owner:
        raise ApprovalInvalidError("target_owner_receipt actor must match proposal.target_owner")
    if eval_owner_receipt.actor != proposal.eval_owner:
        raise ApprovalInvalidError("eval_owner_receipt actor must match proposal.eval_owner")
    if target_owner_receipt.decision != "approved" or eval_owner_receipt.decision != "approved":
        raise ApprovalInvalidError("Both target_owner and eval_owner receipts must be 'approved'")
    if target_owner_receipt.expires_at is None or target_owner_receipt.expires_at <= now_iso:
        raise ApprovalInvalidError("target_owner_receipt is expired")
    if eval_owner_receipt.expires_at is None or eval_owner_receipt.expires_at <= now_iso:
        raise ApprovalInvalidError("eval_owner_receipt is expired")

    prop_digest = digest_value(proposal)
    if (
        target_owner_receipt.subject_digest != prop_digest
        or eval_owner_receipt.subject_digest != prop_digest
    ):
        raise ApprovalInvalidError("Owner approval receipts must bind exact H(TargetProposal)")

    key = intake_key(proposal)
    req_digest = digest_value(
        {
            "proposal": proposal.model_dump(mode="json", exclude_unset=True),
            "target_owner_receipt_id": target_owner_receipt.receipt_id,
            "eval_owner_receipt_id": eval_owner_receipt.receipt_id,
        }
    )

    existing = conn.execute(
        "SELECT request_digest, target_task_id, receipt_json FROM wf_intake WHERE intake_key = ?",
        (key,),
    ).fetchone()
    if existing is not None:
        if existing["request_digest"] != req_digest:
            raise IdempotencyDriftError(
                f"Intake key {key} reused with drifted proposal or approval body"
            )
        return DecisionReceipt.model_validate_json(str(existing["receipt_json"])), False

    accepted = DecisionReceipt(
        kind="DecisionReceipt",
        root_id=proposal.root_id,
        mission_id=proposal.mission_id,
        mission_version=proposal.mission_version,
        branch_id=proposal.branch_id,
        receipt_id=f"rcpt-intake-{key[:12]}",
        action="proposal.submit",
        decision="accepted",
        actor=proposal.target_owner,
        role="intake",
        subject_digest=prop_digest,
        semantic_digest=req_digest,
        auth_version=max(target_owner_receipt.auth_version, eval_owner_receipt.auth_version),
        pause_generation=max(
            target_owner_receipt.pause_generation, eval_owner_receipt.pause_generation
        ),
        lock_digest=target_owner_receipt.lock_digest,
        idempotency_key=f"intake:{key[:24]}",
        reason="Dual-signature proposal intake accepted",
        issued_at=now_iso,
        expires_at=None,
        target_task_id=target_task_id,
    )
    conn.execute(
        """
        INSERT INTO wf_intake (
            intake_key, scope_id, request_digest, proposal_id,
            target_task_id, receipt_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            key,
            scope_id,
            req_digest,
            proposal.proposal_id,
            target_task_id,
            canonical_json(accepted.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    return accepted, True
