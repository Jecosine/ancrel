"""Retain all evaluated lineage and sample across occupied behavior niches."""

import json
import random
from bisect import bisect_right
from typing import Self

from .archive import LineageParetoArchive, _feasible
from .models import ArchiveSnapshot, CandidateNode, MapElitesConfig


class MapElitesArchive:
    def __init__(self, experiment_id: str, config: MapElitesConfig) -> None:
        self.experiment_id = experiment_id
        self.config = config
        self._lineage = LineageParetoArchive(experiment_id)
        self._cells: dict[str, CandidateNode] = {}

    @classmethod
    def from_config(cls, experiment_id: str, config: MapElitesConfig) -> Self:
        return cls(experiment_id, config)

    def _cell(self, node: CandidateNode) -> str:
        assert node.metrics is not None
        coordinates: list[str | int] = []
        for axis in self.config.axes:
            value = node.metrics.behavior_descriptors.get(axis.name)
            if axis.categories and isinstance(value, str) and value in axis.categories:
                coordinates.append(value)
            elif axis.cut_points and isinstance(value, int | float):
                coordinates.append(bisect_right(axis.cut_points, value))
            else:
                raise ValueError(f"Missing or invalid behavior descriptor {axis.name}")
        return json.dumps(coordinates, separators=(",", ":"), ensure_ascii=False)

    def _fitness(self, node: CandidateNode) -> tuple[tuple[float, ...], str]:
        assert node.metrics is not None
        objectives = {o.name: o for o in node.metrics.objectives}
        values = []
        for name, direction in self.config.fitness_axes:
            axis = objectives.get(name)
            if axis is None or axis.direction != direction:
                raise ValueError(f"Missing or inconsistent fitness axis {name}")
            values.append(axis.value if direction == "minimize" else -axis.value)
        return tuple(values), node.candidate_id

    def add(self, node: CandidateNode) -> None:
        if not _feasible(node):
            self._lineage.add(node)
            return
        cell = self._cell(node)
        fitness = self._fitness(node)
        self._lineage.add(node)
        previous = self._cells.get(cell)
        if previous is None or fitness < self._fitness(previous):
            self._cells[cell] = node.model_copy(deep=True, update={"map_elites_cell": cell})

    def frontier(self) -> tuple[CandidateNode, ...]:
        pareto = LineageParetoArchive(self.experiment_id)
        cells = {}
        for key, elite in self._cells.items():
            cells[elite.candidate_id] = key
            pareto.add(elite)
        return tuple(
            n.model_copy(update={"map_elites_cell": cells[n.candidate_id]})
            for n in pareto.frontier()
        )

    def nodes(self) -> tuple[CandidateNode, ...]:
        frontier = {n.candidate_id for n in self.frontier()}
        cells = {n.candidate_id: key for key, n in self._cells.items()}
        return tuple(
            n.model_copy(
                update={
                    "is_pareto_frontier": n.candidate_id in frontier,
                    "pareto_rank": 0 if n.candidate_id in frontier else None,
                    "map_elites_cell": cells.get(n.candidate_id),
                }
            )
            for n in self._lineage.nodes()
        )

    def select_parents(self, k: int, rng_seed: int) -> tuple[CandidateNode, ...]:
        pool = sorted((n for n in self.nodes() if n.map_elites_cell), key=lambda n: n.candidate_id)
        return tuple(random.Random(rng_seed).sample(pool, min(k, len(pool))))

    def snapshot(self) -> ArchiveSnapshot:
        cells = {key: n.candidate_id for key, n in sorted(self._cells.items())}
        return self._lineage.snapshot().model_copy(
            update={
                "archive_kind": "map_elites",
                "cells": cells,
                # In the wire index frontier_ids means all retained cell elites (vector 11).
                "frontier_ids": tuple(sorted(cells.values())),
            }
        )

    def restore(self, snapshot: ArchiveSnapshot, nodes: tuple[CandidateNode, ...]) -> None:
        restored = type(self).from_config(self.experiment_id, self.config)
        for node in nodes:
            restored.add(node)
        if len(nodes) != snapshot.total_evaluated or restored.snapshot() != snapshot:
            raise ValueError("Retained nodes do not match the MAP-Elites index")
        self._cells, self._lineage = restored._cells, restored._lineage
