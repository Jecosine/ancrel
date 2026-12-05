import json
from pathlib import Path

import pytest
from ancrel_rsi_evolution.map_elites import MapElitesArchive
from ancrel_rsi_evolution.models import (
    ArchiveSnapshot,
    BehaviorAxisSpec,
    CandidateNode,
    MapElitesConfig,
)

GOLDEN = Path(__file__).resolve().parents[5] / "schemas/golden-vectors/rsi-v1"
CONFIG = MapElitesConfig(
    axes=(
        BehaviorAxisSpec(name="runtime_bucket", categories=("fast", "balanced", "slow")),
        BehaviorAxisSpec(name="search_family", categories=("constructive", "local_search")),
    ),
    fitness_axes=(("optimality_gap", "minimize"), ("solve_time_ms", "minimize")),
)


def test_vector11_and_atomic_restore_of_unannotated_lineage() -> None:
    records = json.loads(next(GOLDEN.glob("11-*.json")).read_bytes())["records"]
    nodes = tuple(CandidateNode.model_validate_json(json.dumps(row)) for row in records[:4])
    expected = ArchiveSnapshot.model_validate_json(json.dumps(records[-1]))
    archive = MapElitesArchive.from_config(expected.experiment_id, CONFIG)
    archive.restore(expected, nodes)
    assert archive.snapshot() == expected
    assert [n.candidate_id for n in archive.frontier()] == records[-2]["frontier_ids"]
    parents = archive.select_parents(5, rng_seed=123)
    assert {n.map_elites_cell for n in parents} == set(expected.cells)
    assert (
        next(n for n in parents if n.candidate_id == "candidate-balanced").is_pareto_frontier
        is False
    )
    assert archive.nodes()[-1].failure_summary and archive.nodes()[-1].map_elites_cell is None
    assert archive.select_parents(5, rng_seed=123) == parents
    rebuilt = MapElitesArchive.from_config(expected.experiment_id, CONFIG)
    rebuilt.restore(archive.snapshot(), archive.nodes())
    assert rebuilt.nodes() == archive.nodes()
    with pytest.raises(ValueError, match="index"):
        archive.restore(expected.model_copy(update={"cells": {}}), nodes)
    assert archive.snapshot() == expected


def test_cut_points_lexicographic_cell_replacement_and_lineage() -> None:
    records = json.loads(next(GOLDEN.glob("11-*.json")).read_bytes())["records"]
    node = CandidateNode.model_validate_json(json.dumps(records[0]))
    assert node.metrics
    metric = node.metrics
    archive = MapElitesArchive.from_config(
        "bins",
        MapElitesConfig(
            axes=(BehaviorAxisSpec(name="size", cut_points=(2.0, 4.0)),),
            fitness_axes=(("quality", "maximize"), ("solve_time_ms", "minimize")),
        ),
    )

    def add(name: str, size: float, quality: float, runtime: float) -> None:
        objectives = (
            metric.objectives[0].model_copy(
                update={"name": "quality", "direction": "maximize", "value": quality}
            ),
            metric.objectives[1].model_copy(update={"value": runtime}),
        )
        node_metrics = metric.model_copy(
            update={"behavior_descriptors": {"size": size}, "objectives": objectives}
        )
        archive.add(node.model_copy(update={"candidate_id": name, "metrics": node_metrics}))

    add("below", 1, 3, 5)
    add("equal", 2, 4, 7)
    add("fast_tie", 3, 4, 6)
    add("high", 4, 10, 5)
    assert archive.snapshot().cells == {"[0]": "below", "[1]": "fast_tie", "[2]": "high"}
    assert {n.candidate_id for n in archive.frontier()} == {"high"}
    assert not next(n for n in archive.nodes() if n.candidate_id == "equal").map_elites_cell
    expected = archive.snapshot()
    with pytest.raises(ValueError):
        archive.add(node)
    assert archive.snapshot() == expected
