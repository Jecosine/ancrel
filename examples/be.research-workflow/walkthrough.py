"""Offline walkthrough: quote -> bundle -> intervention -> proposed do -> activation -> correction -> stale block -> brief."""

from __future__ import annotations

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_research_workflow.models import (
    Budget,
    InterventionSignal,
    ResearchBrief,
    ScopeSelector,
    digest_value,
)
from ancrel_research_workflow.preferences import ScopedPreferenceRouter
from ancrel_research_workflow.refs import (
    LocalRefResolver,
    ProjectionSnapshot,
    advance_head_and_invalidate,
    build_bundle,
    persist_bundle,
)
from ancrel_research_workflow.store import WorkflowStore

T0 = "2026-12-22T09:00:00.000000Z"
T1 = "2026-12-22T09:05:00.000000Z"
T2 = "2026-12-22T09:10:00.000000Z"


def run_walkthrough(root: Path) -> dict[str, object]:
    scope = "scope-demo"
    work = "work-demo"
    branch = "main"
    quote = "Calibration improves selective accuracy by 4.2 points."
    text_v1 = f"Summary: {quote} Measured on a fixed synthetic split."
    art_v1 = digest_value(text_v1)
    proj_v1 = digest_value("proj-v1")

    # 1. Quote capture from immutable projection snapshot
    snap_v1 = ProjectionSnapshot(
        scope_id=scope,
        work_id=work,
        target_id="ms.en",
        target_kind="prose",
        revision_id="r1",
        artifact_digest=art_v1,
        projection_digest=proj_v1,
        language="en",
        sections={"sec1": {"p1": text_v1}},
    )
    resolver = LocalRefResolver({proj_v1: snap_v1})
    start = text_v1.index(quote)
    anchor = resolver.capture(
        proj_v1,
        "ms.en",
        ("sec1", "p1", start, start + len(quote)),
        language="en",
    )
    assert resolver.resolve(anchor, snapshot_digest=proj_v1).status == "exact"

    # 2. Bundle creation & persistence with initial head
    bundle = build_bundle(
        scope_id=scope,
        work_id=work,
        branch_id=branch,
        bundle_id="bundle-1",
        anchors=(anchor,),
        revision_comment="Initial grounded evidence quote",
        author="researcher",
        updated_at=T0,
    )
    store = WorkflowStore(root / "tasks.sqlite3")
    store.migrate(check_task_runtime=False)
    try:
        with store.write_tx() as (conn, _):
            bundle_digest = persist_bundle(conn, bundle, now_iso=T0)
            advance_head_and_invalidate(
                conn,
                scope_id=scope,
                work_id=work,
                target_id="ms.en",
                expected_revision=0,
                new_digest=art_v1,
                reason="bootstrap",
                now_iso=T0,
            )

        # 3. Intervention signal (negative phrasing) -> proposed "do" draft rule
        scopes = (ScopeSelector(dimension="work", value=work),)
        signal = InterventionSignal(
            kind="InterventionSignal",
            signal_id="sig-1",
            scope_id=scope,
            work_id=work,
            branch_id=branch,
            actor="reviewer",
            signal_type="correction",
            content="Don't overstate preliminary synthetic gains.",
            source_digest=art_v1,
            bundle_digest=bundle_digest,
            scopes=scopes,
            created_at=T1,
        )
        router = ScopedPreferenceRouter()
        proposed = router.propose((signal,), scopes=scopes, now_iso=T1)[0]
        assert proposed.status == "draft" and proposed.polarity == "do"

        # 4. Explicit human activation
        active_rule = proposed.model_copy(
            update={"status": "active", "approved_by": "reviewer", "updated_at": T1}
        )
        route = router.route((active_rule,), context={"scope_id": scope, "work": work})
        assert [r.rule_id for r in route.applied] == [active_rule.rule_id]

        # 5. Correction advances upstream head -> stale invalidation block on bundle
        art_v2 = digest_value("Summary: Revised manuscript text after correction.")
        with store.write_tx() as (conn, _):
            affected = advance_head_and_invalidate(
                conn,
                scope_id=scope,
                work_id=work,
                target_id="ms.en",
                expected_revision=1,
                new_digest=art_v2,
                reason="manuscript_correction",
                now_iso=T2,
            )
            row = conn.execute(
                "SELECT status FROM wf_bundle WHERE scope_id = ? AND bundle_id = ?",
                (scope, "bundle-1"),
            ).fetchone()
            bundle_status = str(row["status"])
        assert bundle_digest in affected
        assert bundle_status == "stale"

        # 6. Emit final ResearchBrief reflecting stale block and active rule digest
        brief = ResearchBrief(
            kind="ResearchBrief",
            root_id="root-demo",
            mission_id="mission-demo",
            mission_version=1,
            branch_id=branch,
            brief_id="brief-1",
            question_ids=("q-1",),
            hypothesis_ids=("h-1",),
            probe_result_digests=(art_v2,),
            evidence_ids=(bundle.bundle_id,),
            counterevidence_ids=(),
            conclusion="Bundle marked stale after manuscript correction; re-verification required.",
            limitations=("Synthetic single-node walkthrough with no remote I/O.",),
            dissent=(),
            review_receipt_ids=("rcpt-1",),
            next_step="review",
            next_cost=Budget(calls=1),
        )
        return {
            "anchor_short_hash": anchor.short_hash,
            "bundle_digest": bundle_digest,
            "proposed_status": proposed.status,
            "proposed_polarity": proposed.polarity,
            "active_rule_id": active_rule.rule_id,
            "stale_bundle_status": bundle_status,
            "brief_id": brief.brief_id,
            "brief_next_step": brief.next_step,
        }
    finally:
        store.close()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        print(json.dumps(run_walkthrough(Path(tmp)), indent=2))
