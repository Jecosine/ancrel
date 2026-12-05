"""Immutable image entry point mounted at solver/heuristics/scheduler.py in this example."""

import json
import subprocess
from pathlib import Path
from typing import Any

SEARCH_FAMILY = "greedy"


def solve(case: dict[str, Any], seed: int) -> list[list[int]]:
    # Input records and the executable path are supplied by the trusted runner.
    binary = Path(__file__).resolve().parents[2] / "solver-native"
    process = subprocess.run(
        [str(binary), "--seed", str(seed)], input=json.dumps(case), text=True,
        stdout=subprocess.PIPE, check=True, timeout=10,
    )
    return json.loads(process.stdout)
