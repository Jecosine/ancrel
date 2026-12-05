"""Compose the same development callbacks with a host-approved native artifact."""

import shutil
from pathlib import Path

from ancrel_rsi_evolution.cascade import CascadeEvaluator
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_evolution.models import CandidateNode, CascadeConfig, ScopedCodePolicy, TierSpec
from ancrel_rsi_evolution.ports import CascadeEvaluatorPort, SealedHoldoutEvaluator
from ancrel_rsi_kernel.storage import now
from ancrel_rsi_solver_starter.tiers import PACKAGE, SCHEDULER, BenchmarkTier, Execution


def prepare(binary: Path, folder: Path) -> CandidateNode:
    folder = folder.resolve()
    folder.mkdir()
    source = folder / SCHEDULER
    source.parent.mkdir(parents=True)
    shutil.copyfile(Path(__file__).with_name("bridge.py"), source)
    shutil.copyfile(PACKAGE / "runner_entry.py", folder / "runner_entry.py")
    shutil.copyfile(binary, folder / "solver-native")
    (folder / "solver-native").chmod(0o555)
    return CandidateNode(
        candidate_id="native",
        parent_ids=(),
        generation=0,
        mutation_operator="native-build",
        draft_ref=str(folder),
        artifact_sha256=fingerprint(folder),
        status="proposed",
        verdict="not_evaluated",
        created_at=now(),
    )


def fingerprint(folder: Path) -> str:
    return ScopedCodeOntologyAdapter.immutable_manifest(folder, ("**",))


def tiers(folder: Path, execution: Execution) -> tuple[BenchmarkTier, BenchmarkTier]:
    folder = folder.resolve()

    def resolve(node: CandidateNode) -> Path:
        if node.draft_ref != str(folder):
            raise ValueError("Native artifact digest mismatch")
        # Every file in a reviewed binary artifact is immutable, including its launcher.
        ScopedCodeOntologyAdapter.from_workspace(
            folder,
            policy=ScopedCodePolicy(
                mutable_globs=("solver/heuristics/*.py",),
                immutable_globs=("**",),
                immutable_manifest_sha256=node.artifact_sha256,
            ),
        )
        return folder

    return (
        BenchmarkTier("tier0_invariants", execution, resolve),
        BenchmarkTier("tier1_dev_benchmark", execution, resolve),
    )


def cascade(
    folder: Path,
    execution: Execution,
    sealed: SealedHoldoutEvaluator,
    *,
    evaluator: type[CascadeEvaluatorPort] = CascadeEvaluator,
) -> CascadeEvaluatorPort:
    first, second = tiers(folder, execution)
    config = CascadeConfig(
        tiers=(
            TierSpec(tier=first.tier, suite_id="native-invariants"),
            TierSpec(tier=second.tier, suite_id="solver-dev"),
            TierSpec(tier="tier2_sealed_holdout", suite_id="solver-window-v1"),
        )
    )
    return evaluator.from_config(config, tier0=first, tier1=second, sealed=sealed)
