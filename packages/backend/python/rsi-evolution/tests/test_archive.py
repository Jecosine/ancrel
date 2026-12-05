import pytest
from ancrel_rsi_evolution import CandidateNode, MetricVector
from ancrel_rsi_evolution.archive import LineageParetoArchive
from jsonschema import Draft202012Validator

pytest_plugins = ("evolution_fixtures",)


def test_multi_objective_frontier_and_failed_contrast(
    node: CandidateNode, schema: Draft202012Validator
) -> None:
    archive = LineageParetoArchive("exp")
    archive.add(node)
    assert node.metrics

    def child(name: str, quality: int, time: int, feasible: bool = True) -> CandidateNode:
        axes = tuple(
            a.model_copy(update={"value": v})
            for a, v in zip(node.metrics.objectives, (quality, time), strict=True)
        )
        return node.model_copy(
            update={
                "candidate_id": name,
                "parent_ids": ("first",),
                "metrics": MetricVector(hard_invariants_passed=feasible, objectives=axes),
            }
        )

    for n in (
        child("slow", 4, 3),
        child("better", 4, 2),
        child("fast", 2, 1),
        child("invalid", 9, 0, False),
    ):
        archive.add(n)
    assert [n.candidate_id for n in archive.frontier()] == ["better", "fast"]
    assert archive.failed_siblings(node)[0].failure_summary
    snapshot = archive.snapshot()
    assert snapshot.total_failed_retained == 1
    schema.validate(snapshot.model_dump(mode="json"))
    other = LineageParetoArchive("exp")
    other.restore(snapshot, archive.nodes())
    assert other.select_parents(2, 17) == archive.select_parents(2, 17)
    assert other.snapshot() == snapshot
    with pytest.raises(ValueError):
        other.restore(snapshot, archive.frontier())
    with pytest.raises(ValueError):
        other.add(child("better", 3, 4))


@pytest.mark.parametrize("verdict", ["untrusted", "not_evaluated", "failed"])
def test_gate_requires_passing_evidence(node: CandidateNode, verdict: str) -> None:
    archive = LineageParetoArchive("exp")
    archive.add(node.model_copy(update={"verdict": verdict}))
    assert not archive.frontier() and archive.snapshot().total_failed_retained == 1
