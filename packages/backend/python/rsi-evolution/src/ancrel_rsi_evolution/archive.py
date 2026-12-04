"""Pareto frontier with immutable lineage and replayable parent selection."""

import random
from datetime import UTC, datetime

from .models import ArchiveSnapshot, CandidateNode


def _feasible(node: CandidateNode) -> bool:
    return (
        node.verdict == "passed"
        and node.metrics is not None
        and node.metrics.hard_invariants_passed
        and all(t.verdict == "passed" for t in node.tier_outcomes if t.tier == "tier0_invariants")
    )


def _values(node: CandidateNode) -> dict[tuple[str, str, str], float]:
    assert node.metrics is not None
    axes = node.metrics.objectives
    if not axes or len({a.name for a in axes}) != len(axes):
        raise ValueError("Evaluated elites require distinct named objectives")
    return {
        (a.name, a.direction, a.unit): a.value if a.direction == "maximize" else -a.value
        for a in axes
    }


class LineageParetoArchive:
    def __init__(self, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        self._nodes: dict[str, CandidateNode] = {}
        self._frontier: set[str] = set()

    def add(self, node: CandidateNode) -> None:
        if node.status != "evaluated":
            raise ValueError("Archive expects evaluated nodes")
        node = node.model_copy(
            deep=True,
            update={"is_pareto_frontier": False, "pareto_rank": None, "map_elites_cell": None},
        )
        feasible = _feasible(node)
        if not feasible and not node.failure_summary:
            node = node.model_copy(
                update={
                    "failure_summary": "Development evidence: " + node.verdict
                    if node.verdict != "passed"
                    else "Missing passing hard-invariant evidence"
                }
            )
        previous = self._nodes.get(node.candidate_id)
        if previous:
            if (
                previous.model_copy(update={"is_pareto_frontier": False, "pareto_rank": None})
                != node
            ):
                raise ValueError("Candidate identity already bound")
            return
        if feasible:
            values = _values(node)
            dominated = set()
            for other_id in sorted(self._frontier):
                other = _values(self._nodes[other_id])
                if other.keys() != values.keys():
                    raise ValueError("Objective names, directions and units must match")
                if values == other:
                    continue
                if all(other[k] >= v for k, v in values.items()):
                    break
                if all(other[k] <= v for k, v in values.items()):
                    dominated.add(other_id)
            else:
                for key in dominated:
                    self._nodes[key] = self._nodes[key].model_copy(
                        update={"is_pareto_frontier": False, "pareto_rank": None}
                    )
                self._frontier.difference_update(dominated)
                self._frontier.add(node.candidate_id)
                node = node.model_copy(update={"is_pareto_frontier": True, "pareto_rank": 0})
        self._nodes[node.candidate_id] = node

    def nodes(self) -> tuple[CandidateNode, ...]:
        return tuple(n.model_copy(deep=True) for n in self._nodes.values())

    def frontier(self) -> tuple[CandidateNode, ...]:
        return tuple(self._nodes[k].model_copy(deep=True) for k in sorted(self._frontier))

    def select_parents(self, k: int, rng_seed: int) -> tuple[CandidateNode, ...]:
        pool = self.frontier()
        return tuple(random.Random(rng_seed).sample(pool, min(k, len(pool))))

    def failed_siblings(self, parent: CandidateNode) -> tuple[CandidateNode, ...]:
        family = {parent.candidate_id, *parent.parent_ids}
        return tuple(
            n for n in self.nodes() if n.failure_summary and family.intersection(n.parent_ids)
        )

    def snapshot(self) -> ArchiveSnapshot:
        return ArchiveSnapshot(
            experiment_id=self.experiment_id,
            archive_kind="pareto",
            frontier_ids=tuple(sorted(self._frontier)),
            cells={},
            total_evaluated=len(self._nodes),
            total_failed_retained=sum(not _feasible(n) for n in self._nodes.values()),
            created_at=max(
                (n.created_at for n in self._nodes.values()),
                default=datetime(1970, 1, 1, tzinfo=UTC),
            ),
        )

    def restore(self, snapshot: ArchiveSnapshot, nodes: tuple[CandidateNode, ...]) -> None:
        restored = LineageParetoArchive(self.experiment_id)
        for node in nodes:
            restored.add(node)
        if len(nodes) != len(restored._nodes) or restored.snapshot() != snapshot:
            raise ValueError("Retained nodes do not match the archive index")
        self._nodes, self._frontier = restored._nodes, restored._frontier
