"""Run from the repository root with the Python workspace selected."""

from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_rsi_kernel.artifacts import LocalArtifactStore
from ancrel_rsi_kernel.evaluation import TIERS, EvalGate
from ancrel_rsi_kernel.models import EvaluationSuite, PerCaseOutcome


def main() -> None:
    with TemporaryDirectory() as folder:
        store = LocalArtifactStore(Path(folder))
        baseline = store.put(b"Write a summary.\n")
        candidate = store.put(b"Write a concise summary.\n", baseline.artifact_id)
        suites = [
            EvaluationSuite(suite_id=tier, tier=tier, case_ids=["sample"]) for tier in TIERS
        ]
        frozen = EvalGate.freeze_inputs(suites, candidate.sha256)
        before = EvalGate.summarize(frozen, [])
        case = PerCaseOutcome(case_id="sample", verdict="passed", trust_level="verified",
                              violations=[])
        after = EvalGate.summarize(frozen, [case])
        print(f"Without evidence: {before.verdict}")
        print(f"With evidence: {after.verdict} ({after.unique_case_count} case across 3 tiers)")
        print(f"Baseline: {store.read(baseline).decode().strip()}")


if __name__ == "__main__":
    main()
