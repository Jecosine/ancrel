import json
from pathlib import Path

import pytest
from ancrel_rsi_evolution.models import CounterexampleTrace
from ancrel_rsi_kernel.errors import ImmutablePathViolationError
from ancrel_rsi_solver_starter.policy import check_inputs
from ancrel_rsi_solver_starter.solver_workspace.solver.heuristics.scheduler import search
from ancrel_rsi_solver_starter.solver_workspace.solver.verifier.feasibility import (
    lower_bound,
    verify,
    weighted_makespan,
)
from ancrel_rsi_solver_starter.tiers import DEV, WORKSPACE

from test_support import copy_example

CASE = {"id": "tiny", "machines": [[2, 2]], "jobs": [[1, 1, 3, "a", 2], [1, 1, 2, "b", 1]]}
GOOD = [[0, 0, 0], [1, 0, 0]]


def test_half_open_capacity_and_tag_release() -> None:
    assert verify(CASE, GOOD, GOOD) is None
    sequential = [[0, 0, 0], [1, 0, 3]]
    jobs = [[2, 2, 3, "same", 1], [2, 2, 2, "same", 1]]
    assert verify({**CASE, "jobs": jobs}, sequential, sequential) is None


@pytest.mark.parametrize(
    ("rows", "repeat", "invariant"),
    [
        (GOOD[:1], GOOD, "assignment"),
        ([GOOD[0], GOOD[0]], GOOD, "assignment"),
        ([[0, 0, -1], GOOD[1]], GOOD, "assignment"),
        ([[True, 0, 0], GOOD[1]], GOOD, "assignment"),
        (GOOD, [GOOD[0], [1, 0, 3]], "determinism"),
        ([[0, 3, 0], GOOD[1]], GOOD, "assignment"),
    ],
)
def test_invalid_placement(rows: object, repeat: object, invariant: str) -> None:
    trace = verify(CASE, rows, repeat)
    assert isinstance(trace, CounterexampleTrace)
    assert trace.case_id == "tiny" and trace.invariant_name == invariant


@pytest.mark.parametrize(
    ("second", "name"),
    [
        ([2, 1, 2, "b", 1], "capacity"),
        ([1, 2, 2, "b", 1], "capacity"),
        ([1, 1, 2, "a", 1], "conflict"),
    ],
)
def test_slot_conflict(second: list[object], name: str) -> None:
    trace = verify({**CASE, "jobs": [CASE["jobs"][0], second]}, GOOD, GOOD)
    assert trace and trace.invariant_name == name and trace.details["slot"] == 0
    assert trace.details["jobs"] == [0, 1]


@pytest.mark.parametrize("sealed", [False, True], ids=["dev", "sealed"])
def test_priority_search_beats_baseline_and_bound(tmp_path: Path, sealed: bool) -> None:
    folder = DEV
    if sealed:
        folder = copy_example("be.rsi-solver-starter/sealed_benchmarks", tmp_path / "sealed")
        assert not folder.is_relative_to(WORKSPACE)
    strict = 0
    for line in (folder / "cases.jsonl").read_text().splitlines():
        case = json.loads(line)
        assert case["lower_bound"] == lower_bound(case)
        greedy = search(case, 17, "greedy", 4)
        assert verify(case, greedy, greedy) is None
        for family in ("local_search", "tabu_like"):
            schedule = search(case, 17, family, 4)
            assert verify(case, schedule, search(case, 17, family, 4)) is None
            score = weighted_makespan(case, schedule)
            assert case["lower_bound"] <= score <= weighted_makespan(case, greedy)
            strict += score < weighted_makespan(case, greedy)
    assert strict > 0


def test_pinned_verifier_and_dev_inputs(tmp_path: Path) -> None:
    import shutil

    copy = tmp_path / "workspace"
    shutil.copytree(WORKSPACE, copy)
    check_inputs(copy)
    with (copy / "benchmarks/dev/cases.jsonl").open("a") as stream:
        stream.write("\n")
    with pytest.raises(ImmutablePathViolationError):
        check_inputs(copy)
