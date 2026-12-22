"""Study membership, ResearchQuestion ancestry, DiscoveryNote vault, and promotion (§3E–F)."""

from __future__ import annotations

import sqlite3
from collections.abc import Sequence

from ancrel_task_runtime.models import Sha256

from .approvals import ApprovalSubject, consume_approval, verify_approval
from .errors import LineageError
from .models import (
    DecisionReceipt,
    DiscoveryNote,
    DiscoveryRelation,
    Horizon,
    ResearchQuestion,
    Study,
    canonical_json,
    digest_value,
)
from .store import WorkflowStore


def register_study(conn: sqlite3.Connection, study: Study, *, now_iso: str) -> Sha256:
    if study.promotion is not None:
        raise LineageError(
            "Promoted studies must be created through promote_to_new_study",
            reason="ERR_PROMOTION_REQUIRED",
        )
    s_digest = digest_value(study)
    existing = conn.execute(
        "SELECT digest FROM wf_study WHERE root_id = ? AND study_id = ?",
        (study.root_id, study.study_id),
    ).fetchone()
    if existing is not None:
        if existing["digest"] == s_digest:
            return s_digest
        raise LineageError(f"Study {study.study_id!r} already exists with different content")
    conn.execute(
        """
        INSERT INTO wf_study (
            root_id, study_id, work_id, branch_id, digest, origin_note_id, body_json, created_at
        ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
        """,
        (
            study.root_id,
            study.study_id,
            study.work_id,
            study.branch_id,
            s_digest,
            canonical_json(study.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    return s_digest


def register_rq(conn: sqlite3.Connection, rq: ResearchQuestion, *, now_iso: str) -> Sha256:
    study_row = conn.execute(
        "SELECT work_id, branch_id FROM wf_study WHERE root_id = ? AND study_id = ?",
        (rq.root_id, rq.study_id),
    ).fetchone()
    if study_row is None:
        raise LineageError(f"Study {rq.study_id!r} does not exist under root {rq.root_id!r}")
    if rq.trunk_binding == "main_trunk" and rq.branch_id != study_row["branch_id"]:
        raise LineageError(
            f"main_trunk RQ {rq.rq_id!r} must bind study trunk branch {study_row['branch_id']!r}"
        )
    if rq.parent_rq_id is not None:
        if rq.parent_rq_id == rq.rq_id:
            raise LineageError(
                f"ResearchQuestion {rq.rq_id!r} cannot be its own parent", reason="ERR_CYCLE"
            )
        parent_row = conn.execute(
            "SELECT study_id, parent_rq_id FROM wf_rq WHERE root_id = ? AND rq_id = ?",
            (rq.root_id, rq.parent_rq_id),
        ).fetchone()
        if parent_row is None:
            raise LineageError(f"Parent RQ {rq.parent_rq_id!r} not found under root {rq.root_id!r}")
        if parent_row["study_id"] != rq.study_id:
            raise LineageError(
                f"Parent RQ {rq.parent_rq_id!r} belongs to study "
                f"{parent_row['study_id']!r}, not {rq.study_id!r}"
            )
        # Walk parent chain to reject cycles
        seen = {rq.rq_id, rq.parent_rq_id}
        cur_parent = parent_row["parent_rq_id"]
        while cur_parent is not None:
            if cur_parent in seen:
                raise LineageError(
                    f"Cycle detected in ResearchQuestion lineage for {rq.rq_id!r}",
                    reason="ERR_CYCLE",
                )
            seen.add(str(cur_parent))
            nxt = conn.execute(
                "SELECT parent_rq_id FROM wf_rq WHERE root_id = ? AND rq_id = ?",
                (rq.root_id, cur_parent),
            ).fetchone()
            cur_parent = nxt["parent_rq_id"] if nxt is not None else None

    rq_digest = digest_value(rq)
    existing = conn.execute(
        "SELECT digest FROM wf_rq WHERE root_id = ? AND rq_id = ?",
        (rq.root_id, rq.rq_id),
    ).fetchone()
    if existing is not None:
        if existing["digest"] == rq_digest:
            return rq_digest
        raise LineageError(f"ResearchQuestion {rq.rq_id!r} already exists with different content")

    conn.execute(
        """
        INSERT INTO wf_rq (
            root_id, study_id, rq_id, parent_rq_id, branch_id, role, status,
            trunk_binding, digest, body_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            rq.root_id,
            rq.study_id,
            rq.rq_id,
            rq.parent_rq_id,
            rq.branch_id,
            rq.role,
            rq.status,
            rq.trunk_binding,
            rq_digest,
            canonical_json(rq.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    return rq_digest


def register_note(conn: sqlite3.Connection, note: DiscoveryNote, *, now_iso: str) -> Sha256:
    rq_row = conn.execute(
        "SELECT study_id, branch_id FROM wf_rq WHERE root_id = ? AND rq_id = ?",
        (note.root_id, note.origin_rq_id),
    ).fetchone()
    if rq_row is None:
        raise LineageError(f"Origin RQ {note.origin_rq_id!r} not found under root {note.root_id!r}")
    if rq_row["study_id"] != note.study_id:
        raise LineageError(
            f"Note {note.note_id!r} study_id {note.study_id!r} does not match "
            f"origin RQ study {rq_row['study_id']!r}"
        )
    if note.visibility_bucket == "main_trunk" and note.origin_branch_id != rq_row["branch_id"]:
        raise LineageError(
            f"Side-branch note {note.note_id!r} cannot self-declare main_trunk eligibility"
        )
    if note.origin_run_id is not None:
        run_row = conn.execute(
            "SELECT root_id, branch_id FROM wf_operation "
            "WHERE operation_id = ? OR external_id = ? LIMIT 1",
            (note.origin_run_id, note.origin_run_id),
        ).fetchone()
        if run_row is not None and (
            run_row["root_id"] != note.root_id or run_row["branch_id"] != note.origin_branch_id
        ):
            raise LineageError(
                f"Origin run {note.origin_run_id!r} does not belong to "
                f"root/branch of note {note.note_id!r}",
                reason="ERR_FOREIGN_RUN",
            )

    n_digest = digest_value(note)
    existing = conn.execute(
        "SELECT digest FROM wf_note WHERE root_id = ? AND note_id = ?",
        (note.root_id, note.note_id),
    ).fetchone()
    if existing is not None:
        if existing["digest"] == n_digest:
            return n_digest
        raise LineageError(f"DiscoveryNote {note.note_id!r} already exists with different content")

    conn.execute(
        """
        INSERT INTO wf_note (
            root_id, study_id, note_id, origin_rq_id, origin_branch_id,
            relation, horizon, visibility_bucket, digest, body_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            note.root_id,
            note.study_id,
            note.note_id,
            note.origin_rq_id,
            note.origin_branch_id,
            note.relation,
            note.horizon,
            note.visibility_bucket,
            n_digest,
            canonical_json(note.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    return n_digest


def promote_to_new_study(
    conn: sqlite3.Connection,
    *,
    scope_id: str,
    new_study: Study,
    approval_id: str,
    subject: ApprovalSubject,
    lock_digest: Sha256,
    now_iso: str,
) -> tuple[DecisionReceipt, bool]:
    """Atomically promote an unarchived vault DiscoveryNote into a linked Study (§3F)."""
    if new_study.promotion is None:
        raise LineageError("new_study.promotion edge is mandatory for vault promotion")
    edge = new_study.promotion
    dest_digest = digest_value(new_study)

    # Idempotency check on unique (scope_id, origin_note_id)
    existing_promo = conn.execute(
        """
        SELECT destination_study_id, destination_digest, receipt_id
        FROM wf_promotion WHERE scope_id = ? AND origin_note_id = ?
        """,
        (scope_id, edge.origin_note_id),
    ).fetchone()
    if existing_promo is not None:
        if (
            existing_promo["destination_study_id"] == new_study.study_id
            and existing_promo["destination_digest"] == dest_digest
        ):
            rec_row = conn.execute(
                "SELECT receipt_json FROM wf_approval WHERE approval_id = ?",
                (approval_id,),
            ).fetchone()
            if rec_row is not None:
                return DecisionReceipt.model_validate_json(str(rec_row["receipt_json"])), False
        raise LineageError(
            f"Note {edge.origin_note_id!r} already promoted to a different study "
            f"{existing_promo['destination_study_id']!r}",
            reason="ERR_PROMOTION_CONFLICT",
        )

    # Verify note exists, is in findings_vault, not archived, matches edge
    note_row = conn.execute(
        """
        SELECT study_id, origin_rq_id, origin_branch_id, horizon, visibility_bucket, digest
        FROM wf_note WHERE root_id = ? AND note_id = ?
        """,
        (new_study.root_id, edge.origin_note_id),
    ).fetchone()
    if note_row is None:
        raise LineageError(f"Origin note {edge.origin_note_id!r} not found")
    if note_row["visibility_bucket"] != "findings_vault":
        raise LineageError("Only findings_vault notes can be promoted to a new study")
    if note_row["horizon"] == "archived":
        raise LineageError("Archived vault notes cannot be promoted")
    if (
        note_row["study_id"] != edge.origin_study_id
        or note_row["origin_rq_id"] != edge.origin_rq_id
    ):
        raise LineageError("StudyPromotion edge does not match origin note study/RQ")

    if subject.action != "promote_to_new_study" or subject.subject_digest != dest_digest:
        raise LineageError("ApprovalSubject must bind promote_to_new_study and H(new_study)")
    verify_approval(
        conn,
        approval_id=approval_id,
        expected_subject=subject,
        now_iso=now_iso,
        require_unconsumed=True,
    )

    # Ensure fresh study_id and child branch
    if conn.execute(
        "SELECT 1 FROM wf_study WHERE root_id = ? AND study_id = ?",
        (new_study.root_id, new_study.study_id),
    ).fetchone():
        raise LineageError(f"Destination study {new_study.study_id!r} already exists")

    # Register inactive branch (does NOT switch active branch or reset root quota!)
    conn.execute(
        """
        INSERT INTO wf_branch (
            root_id, branch_id, parent_branch_id, state, lock_digest, created_at, updated_at
        ) VALUES (?, ?, ?, 'inactive', ?, ?, ?)
        """,
        (
            new_study.root_id,
            new_study.branch_id,
            note_row["origin_branch_id"],
            lock_digest,
            now_iso,
            now_iso,
        ),
    )
    conn.execute(
        """
        INSERT INTO wf_study (
            root_id, study_id, work_id, branch_id, digest, origin_note_id, body_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            new_study.root_id,
            new_study.study_id,
            new_study.work_id,
            new_study.branch_id,
            dest_digest,
            edge.origin_note_id,
            canonical_json(new_study.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    conn.execute(
        """
        INSERT INTO wf_promotion (
            scope_id, origin_note_id, destination_study_id, origin_study_id,
            origin_rq_id, source_digest, destination_digest, receipt_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            scope_id,
            edge.origin_note_id,
            new_study.study_id,
            edge.origin_study_id,
            edge.origin_rq_id,
            str(note_row["digest"]),
            dest_digest,
            approval_id,
            now_iso,
        ),
    )
    WorkflowStore.add_dependency(
        conn,
        scope_id=scope_id,
        upstream_digest=str(note_row["digest"]),
        downstream_digest=dest_digest,
    )
    consume_approval(conn, approval_id=approval_id, consumer_id=new_study.study_id, now_iso=now_iso)

    rec_row = conn.execute(
        "SELECT receipt_json FROM wf_approval WHERE approval_id = ?",
        (approval_id,),
    ).fetchone()
    assert rec_row is not None
    return DecisionReceipt.model_validate_json(str(rec_row["receipt_json"])), True


def list_vault_notes(
    conn: sqlite3.Connection,
    *,
    root_id: str,
    study_id: str | None = None,
    origin_rq_id: str | None = None,
    relation: DiscoveryRelation | None = None,
    horizon: Horizon | None = None,
) -> tuple[DiscoveryNote, ...]:
    """Separate ACL-filtered findings vault view."""
    clauses = ["root_id = ?", "visibility_bucket = 'findings_vault'"]
    params: list[object] = [root_id]
    if study_id is not None:
        clauses.append("study_id = ?")
        params.append(study_id)
    if origin_rq_id is not None:
        clauses.append("origin_rq_id = ?")
        params.append(origin_rq_id)
    if relation is not None:
        clauses.append("relation = ?")
        params.append(relation)
    if horizon is not None:
        clauses.append("horizon = ?")
        params.append(horizon)
    sql = f"SELECT body_json FROM wf_note WHERE {' AND '.join(clauses)} ORDER BY note_id"
    rows = conn.execute(sql, params).fetchall()
    return tuple(DiscoveryNote.model_validate_json(str(r["body_json"])) for r in rows)


def admit_for_pack(
    *,
    target_study: Study,
    target_rq: ResearchQuestion,
    item_digest: Sha256,
    item_is_note: bool,
    origins: Sequence[DiscoveryNote] | None,
    explicit_grants: frozenset[Sha256] = frozenset(),
) -> bool:
    """SPI §3E pack admission guard. Fails closed on unknown/incomplete origins."""
    if origins is None or target_study.study_id != target_rq.study_id:
        return False
    for source in origins:
        if (
            source.study_id == target_study.study_id
            and source.origin_rq_id == target_rq.rq_id
            and source.origin_branch_id == target_study.branch_id == target_rq.branch_id
            and source.visibility_bucket == target_rq.trunk_binding == "main_trunk"
            and source.horizon == "current_submission"
            and source.relation != "derived_spinoff"
        ):
            continue
        promo = target_study.promotion
        if (
            promo is not None
            and item_is_note
            and item_digest == digest_value(source)
            and source.note_id == promo.origin_note_id
            and source.study_id == promo.origin_study_id
            and source.origin_rq_id == promo.origin_rq_id
        ):
            continue
        source_digest = digest_value(source)
        if item_digest not in explicit_grants or source_digest not in explicit_grants:
            return False
    return True
