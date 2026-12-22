"""Preference routing, don't->do distillation, conflict block, and §3E findings_vault isolation."""

from __future__ import annotations

from pathlib import Path

import pytest
from ancrel_research_workflow.approvals import ApprovalSubject, issue_approval, record_grant
from ancrel_research_workflow.errors import LineageError
from ancrel_research_workflow.lineage import (
    admit_for_pack,
    list_vault_notes,
    promote_to_new_study,
    register_note,
    register_rq,
    register_study,
)
from ancrel_research_workflow.models import (
    Budget,
    DecisionReceipt,
    DiscoveryNote,
    InterventionSignal,
    PreferenceRule,
    ResearchQuestion,
    ScopeSelector,
    Study,
    StudyPromotion,
    digest_value,
)
from ancrel_research_workflow.preferences import ScopedPreferenceRouter
from ancrel_research_workflow.store import WorkflowStore

H = "a" * 64
T = "2026-12-22T01:30:00.000000Z"
EXP = "2027-01-01T00:00:00.000000Z"


def _rule(
    rule_id: str,
    scopes: tuple[ScopeSelector, ...],
    *,
    status: str = "active",
    conflicts_with: tuple[str, ...] = (),
    signals: tuple[str, ...] = ("s1",),
) -> PreferenceRule:
    return PreferenceRule(
        kind="PreferenceRule",
        scope_id="scope-1",
        rule_id=rule_id,
        version=1,
        previous_digest=None,
        polarity="do",
        rule_statement=f"Statement for {rule_id}",
        rationale="reviewed",
        derived_from_signals=signals,
        scopes=scopes,
        status=status,  # type: ignore[arg-type]
        conflicts_with=conflicts_with,
        approved_by="reviewer" if status == "active" else None,
        updated_at=T,
    )


def test_rm003_distill_dont_to_do_conflict_suppression_and_retired_exclusion() -> None:
    router = ScopedPreferenceRouter()
    sig = InterventionSignal(
        kind="InterventionSignal",
        signal_id="dont-1",
        scope_id="scope-1",
        work_id="work-a",
        branch_id="main",
        actor="reviewer",
        signal_type="correction",
        content="Don't use hype adjectives.",
        source_digest=H,
        bundle_digest=None,
        scopes=(ScopeSelector(dimension="work", value="work-a"),),
        created_at=T,
    )
    proposed = router.propose(
        (sig,), scopes=(ScopeSelector(dimension="work", value="work-a"),), now_iso=T
    )
    assert len(proposed) == 1
    assert proposed[0].status == "draft"
    assert proposed[0].approved_by is None
    assert proposed[0].polarity == "do"

    r_ok = _rule("r-ok", (ScopeSelector(dimension="work", value="work-a"),))
    r_c1 = _rule(
        "r-c1", (ScopeSelector(dimension="work", value="work-a"),), conflicts_with=("r-c2",)
    )
    r_c2 = _rule("r-c2", (ScopeSelector(dimension="work", value="work-a"),))
    r_ret = _rule("r-ret", (ScopeSelector(dimension="work", value="work-a"),), status="retired")

    route = router.route(
        (r_ok, r_c1, r_c2, r_ret), context={"scope_id": "scope-1", "work": "work-a"}
    )
    assert [r.rule_id for r in route.applied] == ["r-ok"]
    assert set(route.blocked_ids) == {"r-c1", "r-c2", "r-ret"}


def test_rm004_prose_en_isolation_and_findings_vault_isolation() -> None:
    study = Study(
        kind="Study",
        root_id="r1",
        mission_id="m1",
        mission_version=1,
        study_id="study-a",
        work_id="work-a",
        branch_id="main",
        title="Study A",
    )
    rq2 = ResearchQuestion(
        kind="ResearchQuestion",
        root_id="r1",
        mission_id="m1",
        mission_version=1,
        study_id="study-a",
        branch_id="main",
        rq_id="study-a.RQ2",
        question="Primary question 2",
        role="primary",
        status="active",
        trunk_binding="main_trunk",
        linked_hypotheses=(),
    )
    trunk_note = DiscoveryNote(
        kind="DiscoveryNote",
        root_id="r1",
        mission_id="m1",
        mission_version=1,
        study_id="study-a",
        note_id="n-trunk",
        origin_rq_id="study-a.RQ2",
        origin_branch_id="main",
        relation="negative_result",
        horizon="current_submission",
        visibility_bucket="main_trunk",
        observation="Control observation on main trunk.",
        evidence_ids=(),
    )
    vault_note = DiscoveryNote(
        kind="DiscoveryNote",
        root_id="r1",
        mission_id="m1",
        mission_version=1,
        study_id="study-a",
        note_id="n-spinoff",
        origin_rq_id="study-a.RQ2",
        origin_branch_id="main",
        relation="derived_spinoff",
        horizon="next_paper",
        visibility_bucket="findings_vault",
        observation="Spinoff idea belongs in vault only.",
        evidence_ids=(),
    )

    r_global = _rule(
        "r-global-1", (ScopeSelector(dimension="project", value="proj"),), signals=("s-trunk",)
    )
    r_en = _rule(
        "r-prose-en-1",
        (ScopeSelector(dimension="section", value="paper.prose.en"),),
        signals=("s-trunk",),
    )
    r_eval = _rule(
        "r-exp-eval-1",
        (ScopeSelector(dimension="section", value="experiment.eval"),),
        signals=("s-trunk",),
    )
    r_mixed_vault = _rule(
        "r-vault-mixed",
        (ScopeSelector(dimension="work", value="work-a"),),
        signals=("s-trunk", "s-vault"),
    )

    router = ScopedPreferenceRouter(
        signal_origins={
            "s-trunk": (trunk_note,),
            "s-vault": (vault_note,),
        },
        target_study=study,
        target_rq=rq2,
    )
    route = router.route(
        (r_global, r_en, r_eval, r_mixed_vault),
        context={
            "scope_id": "scope-1",
            "project": "proj",
            "section": "paper.prose.en",
            "work": "work-a",
        },
    )
    assert [r.rule_id for r in route.applied] == ["r-global-1", "r-prose-en-1"]
    assert "r-exp-eval-1" in route.blocked_ids
    assert "r-vault-mixed" in route.blocked_ids

    # Explicit pin admits ONLY the pinned vault note (never mixed rule without its own grant)
    assert (
        admit_for_pack(
            target_study=study,
            target_rq=rq2,
            item_digest=digest_value(vault_note),
            item_is_note=True,
            origins=(vault_note,),
            explicit_grants=frozenset(),
        )
        is False
    )
    assert (
        admit_for_pack(
            target_study=study,
            target_rq=rq2,
            item_digest=digest_value(vault_note),
            item_is_note=True,
            origins=(vault_note,),
            explicit_grants=frozenset({digest_value(vault_note)}),
        )
        is True
    )


def test_multi_rq_promotion_leaves_parent_rq_active_and_isolates_child(tmp_path: Path) -> None:
    store = WorkflowStore(tmp_path / "tasks.sqlite3")
    store.migrate(check_task_runtime=False)
    with store.write_tx() as (conn, _):
        conn.execute(
            """
            INSERT INTO wf_root (
                root_id, scope_id, mission_id, mission_version, active_branch_id,
                paused, pause_generation, auth_version, next_seq, admissions_frozen,
                policy_digest, created_at, updated_at
            ) VALUES ('r1', 'scope-1', 'm1', 1, 'main', 0, 1, 1, 1, 0, ?, ?, ?)
            """,
            (H, T, T),
        )
        record_grant(
            conn,
            root_id="r1",
            principal="lead",
            role="owner",
            action="promote_to_new_study",
            now_iso=T,
        )
        study_a = Study(
            kind="Study",
            root_id="r1",
            mission_id="m1",
            mission_version=1,
            study_id="study-a",
            work_id="work-a",
            branch_id="main",
            title="Study A",
        )
        rq2 = ResearchQuestion(
            kind="ResearchQuestion",
            root_id="r1",
            mission_id="m1",
            mission_version=1,
            study_id="study-a",
            branch_id="main",
            rq_id="study-a.RQ2",
            question="Primary RQ2",
            role="primary",
            status="active",
            trunk_binding="main_trunk",
            linked_hypotheses=(),
        )
        spinoff = DiscoveryNote(
            kind="DiscoveryNote",
            root_id="r1",
            mission_id="m1",
            mission_version=1,
            study_id="study-a",
            note_id="spinoff.seed",
            origin_rq_id="study-a.RQ2",
            origin_branch_id="main",
            relation="derived_spinoff",
            horizon="next_paper",
            visibility_bucket="findings_vault",
            observation="Derived mechanism seed",
            evidence_ids=(),
        )
        register_study(conn, study_a, now_iso=T)
        register_rq(conn, rq2, now_iso=T)
        register_note(conn, spinoff, now_iso=T)

        # Reject self-cycle RQ
        with pytest.raises(LineageError):
            register_rq(
                conn,
                ResearchQuestion(
                    kind="ResearchQuestion",
                    root_id="r1",
                    mission_id="m1",
                    mission_version=1,
                    study_id="study-a",
                    branch_id="side",
                    rq_id="bad.rq",
                    parent_rq_id="bad.rq",
                    question="cycle",
                    role="derived",
                    status="active",
                    trunk_binding="side_branch",
                    linked_hypotheses=(),
                ),
                now_iso=T,
            )

        # Promote spinoff to study-b
        study_b = Study(
            kind="Study",
            root_id="r1",
            mission_id="m1",
            mission_version=1,
            study_id="study-b",
            work_id="work-b",
            branch_id="study-b.main",
            title="Study B",
            promotion=StudyPromotion(
                action="promote_to_new_study",
                origin_study_id="study-a",
                origin_note_id="spinoff.seed",
                origin_rq_id="study-a.RQ2",
            ),
        )
        subj = ApprovalSubject(
            scope_id="scope-1",
            root_id="r1",
            mission_id="m1",
            mission_version=1,
            branch_id="main",
            action="promote_to_new_study",
            subject_digest=digest_value(study_b),
            plan_digest=None,
            sample_digest=None,
            eval_digest=None,
            policy_digest=None,
            baseline_revision=None,
            lock_digest=H,
            preference_snapshot_digest=None,
            authorized_vector=Budget(calls=0),
            actor="lead",
            role="owner",
            grantee="lead",
            auth_version=1,
            expires_at=EXP,
        )
        receipt = DecisionReceipt(
            kind="DecisionReceipt",
            root_id="r1",
            mission_id="m1",
            mission_version=1,
            branch_id="main",
            receipt_id="rcpt-promo",
            action="promote_to_new_study",
            decision="approved",
            actor="lead",
            role="owner",
            subject_digest=subj.subject_digest,
            semantic_digest=subj.semantic_digest(),
            auth_version=1,
            pause_generation=1,
            lock_digest=H,
            idempotency_key="promo-1",
            reason="promote seed",
            issued_at=T,
            expires_at=EXP,
            target_task_id=None,
        )
        issue_approval(conn, approval_id="appr-promo", subject=subj, receipt=receipt, now_iso=T)
        rec, created = promote_to_new_study(
            conn,
            scope_id="scope-1",
            new_study=study_b,
            approval_id="appr-promo",
            subject=subj,
            lock_digest=H,
            now_iso=T,
        )
        assert created is True
        assert rec.receipt_id == "rcpt-promo"

        # Idempotent retry returns same receipt
        rec2, created2 = promote_to_new_study(
            conn,
            scope_id="scope-1",
            new_study=study_b,
            approval_id="appr-promo",
            subject=subj,
            lock_digest=H,
            now_iso=T,
        )
        assert created2 is False
        assert rec2.receipt_id == "rcpt-promo"

        # Parent RQ2 remains active!
        rq2_row = conn.execute("SELECT status FROM wf_rq WHERE rq_id = 'study-a.RQ2'").fetchone()
        assert rq2_row["status"] == "active"

        # Vault view returns spinoff note cleanly
        vault = list_vault_notes(conn, root_id="r1", relation="derived_spinoff")
        assert [n.note_id for n in vault] == ["spinoff.seed"]
    store.close()
