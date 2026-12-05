"""Capture development observations for fair comparisons against the same timing inputs."""

import sqlite3
from pathlib import Path

from ancrel_rsi_evolution.models import CandidateEvaluation, CandidateNode, MetricVector
from ancrel_rsi_evolution.ports import CandidateEvaluator
from ancrel_rsi_kernel.storage import canonical


def deterministic_evidence(result: CandidateEvaluation) -> bytes:
    """Timing, cgroup counters and sampling profiles vary between physical executions."""

    def metrics(vector: MetricVector | None) -> object:
        if vector is None:
            return None
        return {
            "invariants": vector.hard_invariants_passed,
            "objectives": [
                a.model_dump(mode="json")
                for a in vector.objectives
                if a.name not in {"solve_time_ms", "peak_memory_mb"}
            ],
            "behavior": {
                k: v for k, v in vector.behavior_descriptors.items() if k != "runtime_bucket"
            },
        }

    return canonical(
        [
            result.eval_run_id,
            result.verdict,
            result.feedback,
            metrics(result.metrics),
            [
                {
                    **tier.model_dump(
                        mode="json", exclude={"metrics", "duration_ms", "bottleneck_profile"}
                    ),
                    "metrics": metrics(tier.metrics),
                    "profile": {
                        k: v
                        for k, v in tier.bottleneck_profile.items()
                        if k not in {"hotspots", "largest_gaps"}
                    },
                }
                for tier in result.tier_outcomes
            ],
        ]
    )


class ComparisonObservations:
    """A host-managed recording for a fixed solver, runtime image and hardware profile."""

    def __init__(
        self, path: Path, evaluator: CandidateEvaluator, *, use_recorded_timing: bool = True
    ) -> None:
        self.path = path
        self.evaluator = evaluator
        self.use_recorded_timing = use_recorded_timing
        with sqlite3.connect(path) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS observations (operation TEXT, sha TEXT, result TEXT, "
                "PRIMARY KEY (operation, sha))"
            )

    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        key = (operation_id, candidate.artifact_sha256)
        observed = await self.evaluator.evaluate(candidate, operation_id=operation_id)
        with sqlite3.connect(self.path) as db:
            db.execute(
                "INSERT OR IGNORE INTO observations VALUES (?,?,?)",
                (*key, observed.model_dump_json()),
            )
            row = db.execute(
                "SELECT result FROM observations WHERE operation=? AND sha=?", key
            ).fetchone()
        assert row is not None
        reference = CandidateEvaluation.model_validate_json(row[0])
        if deterministic_evidence(reference) != deterministic_evidence(observed):
            raise ValueError("Development results differ from the recorded study")
        return reference if self.use_recorded_timing else observed
