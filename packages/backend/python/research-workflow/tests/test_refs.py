"""RefResolver, composite bundles, EC-006 run-swap fraud, and EC-007 stale invalidation tests."""

from __future__ import annotations

from pathlib import Path

import pytest
from ancrel_research_workflow.errors import ClaimProvenanceError
from ancrel_research_workflow.models import ClaimBinding, digest_value
from ancrel_research_workflow.refs import (
    LocalRefResolver,
    PeerAlignment,
    ProjectionSnapshot,
    advance_head_and_invalidate,
    build_bundle,
    persist_bundle,
    verify_claim_binding,
)
from ancrel_research_workflow.store import WorkflowStore

H1 = "a" * 64
H2 = "b" * 64
T = "2026-12-22T01:30:00.000000Z"


def test_atomic_and_bilingual_resolve_relocation_and_ambiguity() -> None:
    quote = "H1 lowers selective risk by 5.56 points."
    text_v1 = f"Intro. {quote} Tail."
    snap_v1 = ProjectionSnapshot(
        scope_id="scope-1",
        work_id="work-1",
        target_id="ms.en",
        target_kind="prose",
        revision_id="r1",
        artifact_digest=H1,
        projection_digest=digest_value("snap-v1"),
        language="en",
        sections={"sec4": {"p1": text_v1}},
        alignments={
            "pair-1": PeerAlignment(
                pair_id="pair-1",
                peer_target_id="ms.zh",
                peer_revision_id="r1",
                peer_language="zh",
                peer_projection_digest=H1,
                peer_location=("sec4", "p1", 0, 4),
                peer_quote="潮湿条件",
            )
        },
    )
    # Moved quote in a different block inside the same section -> stale with relocated candidate
    snap_moved = ProjectionSnapshot(
        scope_id="scope-1",
        work_id="work-1",
        target_id="ms.en",
        target_kind="prose",
        revision_id="r2",
        artifact_digest=H2,
        projection_digest=digest_value("snap-v2"),
        language="en",
        sections={"sec4": {"p1": "Header moved.", "p2": f"Moved. {quote} End."}},
    )
    # Duplicate quote -> ambiguous (refuses silent pick)
    snap_dup = ProjectionSnapshot(
        scope_id="scope-1",
        work_id="work-1",
        target_id="ms.en",
        target_kind="prose",
        revision_id="r3",
        artifact_digest=H2,
        projection_digest=digest_value("snap-v3"),
        language="en",
        sections={"sec4": {"p1": f"{quote} {quote}"}},
    )
    resolver = LocalRefResolver(
        {
            snap_v1.projection_digest: snap_v1,
            snap_moved.projection_digest: snap_moved,
            snap_dup.projection_digest: snap_dup,
        }
    )
    start = text_v1.index(quote)
    anchor = resolver.capture(
        snap_v1.projection_digest,
        "ms.en",
        ("sec4", "p1", start, start + len(quote)),
        language="en",
        pair_id="pair-1",
    )
    assert anchor.bilingual_pair is not None
    assert anchor.bilingual_pair.peer_quote == "潮湿条件"

    # Exact match
    exact = resolver.resolve(anchor, snapshot_digest=snap_v1.projection_digest)
    assert exact.status == "exact"

    # Relocated match -> stale with new candidate location (never silently replaced)
    moved = resolver.resolve(anchor, snapshot_digest=snap_moved.projection_digest)
    assert moved.status == "stale"
    assert len(moved.candidates) == 1
    assert moved.candidates[0].location[1] == "p2"

    # Ambiguous duplicate quote
    amb = resolver.resolve(anchor, snapshot_digest=snap_dup.projection_digest)
    assert amb.status == "ambiguous"
    assert len(amb.candidates) == 2


def test_ec006_claim_to_run_swap_fraud_at_equal_value_084() -> None:
    binding = ClaimBinding(
        claim_id="claim-f1-001",
        claim_revision="v1",
        run_id="run-alpha-01",
        operation_id="op-1",
        lock_digest=H1,
        result_digest=H1,
        sample_digest=H1,
        eval_digest=H1,
        slice_id="slice-a",
        model_digest=H1,
        config_digest=H1,
        baseline_digest=H1,
        metric="macro_f1",
        value_decimal="0.84",
        unit="ratio",
        denominator=72,
        aggregation="mean",
        artifact_digest=H1,
        locator="metrics.json#f1",
    )
    settled_alpha = {**binding.model_dump(mode="json")}
    settled_alpha.pop("claim_id")
    settled_alpha.pop("claim_revision")
    verify_claim_binding(
        binding, settled_alpha, outer_artifact_digest=H1, outer_locator="metrics.json#f1"
    )

    # Same numeric value 0.84, different run_id / slice / denominator -> MUST fail!
    settled_beta = {
        **settled_alpha,
        "run_id": "run-beta-02",
        "slice_id": "slice-b",
        "denominator": 20,
    }
    with pytest.raises(ClaimProvenanceError, match="run_id"):
        verify_claim_binding(binding, settled_beta)


def test_ec007_head_mutation_marks_dependent_bundle_stale(tmp_path: Path) -> None:
    snap = ProjectionSnapshot(
        scope_id="scope-1",
        work_id="work-1",
        target_id="ms.en",
        target_kind="prose",
        revision_id="r1",
        artifact_digest=H1,
        projection_digest=digest_value("s1"),
        language="en",
        sections={"sec4": {"p1": "Measured score is 0.72."}},
    )
    resolver = LocalRefResolver({snap.projection_digest: snap})
    anchor = resolver.capture(snap.projection_digest, "ms.en", ("sec4", "p1", 0, 23), language="en")
    bundle = build_bundle(
        scope_id="scope-1",
        work_id="work-1",
        branch_id="b1",
        bundle_id="bundle-1",
        anchors=(anchor, anchor),  # deduplicated by digest
        revision_comment="Check claim",
        author="reviewer",
        updated_at=T,
    )
    assert len(bundle.anchors) == 1

    store = WorkflowStore(tmp_path / "tasks.sqlite3")
    store.migrate(check_task_runtime=False)
    with store.write_tx() as (conn, _):
        b_digest = persist_bundle(conn, bundle, now_iso=T)
        advance_head_and_invalidate(
            conn,
            scope_id="scope-1",
            work_id="work-1",
            target_id="ms.en",
            expected_revision=0,
            new_digest=H1,
            reason="initial",
            now_iso=T,
        )
        affected = advance_head_and_invalidate(
            conn,
            scope_id="scope-1",
            work_id="work-1",
            target_id="ms.en",
            expected_revision=1,
            new_digest=H2,
            reason="source_number_mutated",
            now_iso=T,
        )
        assert b_digest in affected
        row = conn.execute(
            "SELECT status FROM wf_bundle WHERE scope_id = 'scope-1' AND bundle_id = 'bundle-1'"
        ).fetchone()
        assert row["status"] == "stale"
    store.close()
