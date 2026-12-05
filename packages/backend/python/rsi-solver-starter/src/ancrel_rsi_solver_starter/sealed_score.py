"""Judge for the distributed parameter presets. Invoked in the sealed evaluator child."""

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from ancrel_rsi_kernel.storage import digest

from ancrel_rsi_solver_starter.solver_workspace.solver.heuristics.scheduler import search
from ancrel_rsi_solver_starter.solver_workspace.solver.verifier.feasibility import (
    verify,
    weighted_makespan,
)
from ancrel_rsi_solver_starter.tiers import SCHEDULER
from ancrel_rsi_solver_starter.workspace import preset, priority_threshold


@lru_cache(maxsize=32)
def parameters(sha: str) -> tuple[str, int, int]:
    path = Path(os.environ["SOLVER_ARTIFACTS"]) / sha / "material"
    data = path.read_bytes()
    if digest(data) != sha:
        raise ValueError("Frozen material digest mismatch")
    bundle = json.loads(data)
    return *preset(bundle[SCHEDULER]), priority_threshold(bundle)


def score(row: dict[str, Any], sha: str, artifact_uri: str | None) -> float:
    root = Path(os.environ["SOLVER_ARTIFACTS"])
    if artifact_uri and Path(artifact_uri) != root / sha:
        raise ValueError("Unrecognized artifact URI")
    family, iterations, threshold = parameters(sha)
    row = {**row, "priority_threshold": threshold}
    seed = int(os.environ["SOLVER_SEED"])
    answers = search(row, seed, family, iterations)
    if verify(row, answers, search(row, seed, family, iterations)):
        raise ValueError("Infeasible schedule")
    return float(weighted_makespan(row, answers) / row["lower_bound"] - 1)
