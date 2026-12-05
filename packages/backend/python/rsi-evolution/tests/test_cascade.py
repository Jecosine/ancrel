import json
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.cascade import CascadeEvaluator
from ancrel_rsi_evolution.models import (
    CASCADE_TIER_ORDER,
    CandidateNode,
    CascadeConfig,
    CascadeEvaluationResult,
    CascadeTierOutcome,
    FrozenHoldoutRequest,
    HoldoutResult,
    MetricVector,
    TierSpec,
)

pytest_plugins = ("evolution_fixtures",)
GOLDEN = Path(__file__).resolve().parents[5] / "schemas/golden-vectors/rsi-v1"
CONFIG = CascadeConfig(
    tiers=tuple(TierSpec(tier=t, suite_id=f"suite-{i}") for i, t in enumerate(CASCADE_TIER_ORDER))
)


def golden_veto() -> CascadeEvaluationResult:
    data = json.loads(next(GOLDEN.glob("10-*.json")).read_bytes())["records"][0]
    return CascadeEvaluationResult.model_validate_json(json.dumps(data))


def request(node: CandidateNode) -> FrozenHoldoutRequest:
    return FrozenHoldoutRequest(
        candidate_digest=node.artifact_sha256,
        artifact_uri=node.draft_ref,
        incumbent_digest="a" * 64,
        holdout_window_id="window",
        reference_digests=("b" * 64,),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "signal", ["counterexample", "failed", "untrusted", "not_evaluated", "hard_metrics", "vector10"]
)
async def test_f10_no_later_tier_runs(node: CandidateNode, signal: str) -> None:
    golden = golden_veto()
    failed = golden.tier_outcomes[0]
    if signal != "vector10":
        failed = failed.model_copy(
            update={
                "verdict": signal
                if signal in ("untrusted", "not_evaluated", "failed")
                else "passed",
                "counterexamples": failed.counterexamples if signal == "counterexample" else (),
                "metrics": MetricVector(
                    hard_invariants_passed=signal != "hard_metrics", objectives=()
                ),
            }
        )
    first, second, sealed = AsyncMock(return_value=failed), AsyncMock(), AsyncMock()
    evaluator = CascadeEvaluator.from_config(CONFIG, tier0=first, tier1=second, sealed=sealed)
    candidate = node.model_copy(update={"artifact_sha256": golden.eval_run.candidate_digest})
    result = await evaluator.evaluate_cascade(
        candidate, operation_id=golden.eval_run.eval_run_id, holdout=request(candidate)
    )
    first.assert_awaited_once()
    second.assert_not_awaited()
    sealed.evaluate_holdout.assert_not_awaited()
    assert (
        result.eval_run.verdict == "failed" and not result.aggregate_metrics.hard_invariants_passed
    )
    assert result.veto_reason == "short_circuited_by_tier0_veto"
    assert result.tier_outcomes[1:] == golden.tier_outcomes[1:]
    if signal == "vector10":
        assert result.tier_outcomes == golden.tier_outcomes
        assert result.aggregate_metrics == golden.aggregate_metrics
        assert result.eval_run.model_dump(
            exclude={"input_fingerprint"}
        ) == golden.eval_run.model_dump(exclude={"input_fingerprint"})
        # The published record uses its invariant name as the top-level veto reason.
        assert golden == CascadeEvaluationResult.model_validate_json(golden.model_dump_json())
        feedback = await evaluator.evaluate(candidate, operation_id="search")
        assert json.loads(feedback.feedback)["counterexamples"][0]["details"]["load"] == 12
        second.assert_not_awaited()
        sealed.evaluate_holdout.assert_not_awaited()


@pytest.mark.asyncio
async def test_development_feedback_scenario_and_frozen_sealed_receipt(node: CandidateNode) -> None:
    assert node.metrics
    first = AsyncMock(
        return_value=CascadeTierOutcome(
            tier=CASCADE_TIER_ORDER[0],
            verdict="passed",
            trust_level="verified",
            duration_ms=1,
            metrics=MetricVector(
                hard_invariants_passed=True, objectives=(), cost_metrics=usage(cpu=0.5, wall=0.8)
            ),
        )
    )
    hot = {"path": "heuristic.py", "function": "schedule", "calls": 4, "cpu_seconds": 1.0}
    second = AsyncMock(
        return_value=CascadeTierOutcome(
            tier=CASCADE_TIER_ORDER[1],
            verdict="passed",
            trust_level="verified",
            duration_ms=2000,
            bottleneck_profile={"hotspots": [hot]},
            metrics=node.metrics.model_copy(update={"cost_metrics": usage(cpu=1, wall=2)}),
        )
    )
    sealed = AsyncMock()
    scenario = Mock()
    evaluator = CascadeEvaluator.from_config(
        CONFIG, tier0=first, tier1=second, sealed=sealed, scenario=scenario
    )
    evaluation = await evaluator.evaluate(node, operation_id="search")
    assert (
        evaluation.verdict == "passed" and evaluation.metrics.objectives == node.metrics.objectives
    )
    assert evaluation.metrics.cost_metrics == usage(cpu=1.5, wall=2.8)
    assert json.loads(evaluation.feedback)["bottleneck_profile"]["hotspots"] == [hot]
    assert evaluation.tier_outcomes[-1].reason_code == "development_search_only"
    first.assert_awaited_once_with(node, operation_id="search/tier0", scenario=None)
    second.assert_awaited_once_with(node, operation_id="search/tier1", scenario=scenario)
    frozen = request(node)
    with pytest.raises(ValueError, match="frozen candidate"):
        await evaluator.evaluate_cascade(
            node,
            operation_id="wrong",
            holdout=frozen.model_copy(update={"candidate_digest": "c" * 64}),
        )
    sealed.evaluate_holdout.assert_not_awaited()
    summary = HoldoutResult(
        candidate_digest=node.artifact_sha256,
        holdout_window_id="window",
        verdict="passed",
        sample_count=30,
        objectives=node.metrics.objectives,
        comparisons=(),
    )
    sealed.evaluate_holdout.return_value = summary
    final = await evaluator.evaluate_cascade(node, operation_id="final", holdout=frozen)
    assert final.tier_outcomes[-1].sealed_summary == summary
    sealed.evaluate_holdout.assert_awaited_once_with(
        node.artifact_sha256, node.draft_ref, "a" * 64, "window", reference_digests=("b" * 64,)
    )
    sealed.evaluate_holdout.return_value = summary.model_copy(
        update={"holdout_window_id": "different"}
    )
    with pytest.raises(ValueError, match="receipt"):
        await evaluator.evaluate_cascade(node, operation_id="bad-receipt", holdout=frozen)
