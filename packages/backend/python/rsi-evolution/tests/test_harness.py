import json
from pathlib import Path
from types import ModuleType

import pytest
from ancrel_rsi_evolution import BlindTestComparison, HoldoutQueryLimitExceededError
from ancrel_rsi_evolution.harness import ARMS, FairBudgetBenchmarkHarness
from ancrel_rsi_evolution.holdout import SealedFileHoldoutEvaluator
from ancrel_rsi_evolution.map_elites import MapElitesArchive
from ancrel_rsi_evolution.models import (
    BehaviorAxisSpec,
    BudgetUsage,
    CandidateEvaluation,
    CandidateNode,
    CascadeTierOutcome,
    MapElitesConfig,
    ModelRequest,
    MutationContext,
    MutationProposal,
)
from ancrel_rsi_evolution.mutators import ReflectiveDiffMutator
from jsonschema import Draft202012Validator

pytest_plugins = ("evolution_fixtures",)
GOLDEN = next(
    (Path(__file__).resolve().parents[5] / "schemas/golden-vectors/rsi-v1").glob("12*.json")
)


@pytest.mark.asyncio
async def test_four_independent_arms_and_bitwise_replay(
    tmp_path: Path, demo: ModuleType, schema: Draft202012Validator
) -> None:
    receipts = []
    for run in ("first", "second"):
        folder = tmp_path / run
        folder.mkdir()
        loop = await demo.build_loop(folder)
        sealed = SealedFileHoldoutEvaluator(
            demo.prepare_sealed(folder),
            quota_path=folder / "q",
            max_queries=4,
            experiment_id="comparison",
            objective="accuracy",
        )
        harness = FairBudgetBenchmarkHarness(loop, sealed, objective="accuracy")
        comparison = await harness.run_blind_test(
            comparison_id="compare", dev_suite_id="dev", holdout_window_id="messages-v1"
        )
        schema.validate(comparison.model_dump(mode="json"))
        assert tuple(r.arm_id for r in comparison.arms) == ARMS
        assert [r.consumed_budget.consumed_evaluations for r in comparison.arms] == [0, 1, 3, 3]
        assert [r.consumed_budget.consumed_generations for r in comparison.arms] == [0, 1, 1, 3]
        assert all(r.consumed_budget.fits(loop.config.budget_limits) for r in comparison.arms)
        independent = loop.store.load("keywords/compare/best_of_n")
        assert all(n.parent_ids == ("accepted",) for n in independent.nodes[1:])
        assert {c.reference_digest for c in comparison.arms[-1].sealed_holdout.comparisons} == {
            r.sealed_holdout.candidate_digest for r in comparison.arms[:-1]
        }
        assert comparison.recommendation in (
            "keep_cheaper_baseline",
            "promote_reflective",
            "inconclusive_need_more_samples",
        )
        assert sealed.remaining_queries == 0
        archive = loop.store.load("keywords/compare/reflective_evolution").model_dump_json()
        assert "busy worker" not in archive
        with pytest.raises(HoldoutQueryLimitExceededError):
            await harness.run_blind_test(
                comparison_id="again", dev_suite_id="dev", holdout_window_id="messages-v1"
            )
        receipts.append(comparison.model_dump_json())
    assert receipts[0] == receipts[1]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("lo", "hi", "expected"),
    [
        (0.02, 0.1, "promote_reflective"),
        (-0.1, -0.02, "keep_cheaper_baseline"),
        (-0.01, 0.02, "inconclusive_need_more_samples"),
    ],
)
async def test_directional_decision(
    tmp_path: Path, demo: ModuleType, lo: float, hi: float, expected: str
) -> None:
    comparison = BlindTestComparison.model_validate_json(
        json.dumps(json.loads(GOLDEN.read_bytes())["records"][0])
    )
    loop = await demo.build_loop(tmp_path)
    service = SealedFileHoldoutEvaluator(
        tmp_path, max_queries=4, quota_path=tmp_path / "q", experiment_id="comparison"
    )
    harness = FairBudgetBenchmarkHarness(loop, service, objective="exact_match")
    baseline = comparison.arms[-1].sealed_holdout
    for direction in ("minimize", "maximize"):
        contrasts = tuple(
            c.model_copy(
                update={
                    "ci_low": lo if direction == "maximize" else -hi,
                    "ci_high": hi if direction == "maximize" else -lo,
                    "direction": direction,
                }
            )
            for c in baseline.comparisons
        )
        last = comparison.arms[-1].model_copy(
            update={"sealed_holdout": baseline.model_copy(update={"comparisons": contrasts})}
        )
        assert harness._recommend([*comparison.arms[:-1], last]) == expected


@pytest.mark.asyncio
async def test_solver_harness_strips_both_mutator_phases_and_retains_reflective_siblings(
    tmp_path: Path,
    demo: ModuleType,
) -> None:
    loop = await demo.build_loop(tmp_path)
    contexts: list[tuple[str, MutationContext]] = []

    class RecordingMutator(ReflectiveDiffMutator):
        def prepare_request(
            self, ctx: MutationContext, ceiling: BudgetUsage | None = None
        ) -> ModelRequest:
            contexts.append(("prepare", ctx))
            return super().prepare_request(ctx, ceiling)

        async def propose_prepared(
            self, ctx: MutationContext, request: ModelRequest
        ) -> MutationProposal:
            contexts.append(("propose", ctx))
            return await super().propose_prepared(ctx, request)

    evaluator = loop.evaluator

    class WithDescriptor:
        async def evaluate(
            self, candidate: CandidateNode, *, operation_id: str
        ) -> CandidateEvaluation:
            result = await evaluator.evaluate(candidate, operation_id=operation_id)
            metrics = result.metrics.model_copy(update={"behavior_descriptors": {"family": "rule"}})
            if operation_id.endswith("/1/evaluate"):
                return result.model_copy(
                    update={
                        "verdict": "failed",
                        "feedback": "failed-sibling-sentinel",
                        "metrics": metrics,
                    }
                )
            return result.model_copy(update={"metrics": metrics})

    loop.config = loop.config.model_copy(update={"archive_kind": "map_elites"})
    loop.archive = MapElitesArchive.from_config(
        loop.config.experiment_id,
        MapElitesConfig(
            axes=(BehaviorAxisSpec(name="family", categories=("rule",)),),
            fitness_axes=(("accuracy", "maximize"),),
        ),
    )
    loop.mutator = RecordingMutator(loop.mutator.provider)
    loop.evaluator = WithDescriptor()
    tier = CascadeTierOutcome(
        tier="tier1_dev_benchmark",
        verdict="passed",
        trust_level="verified",
        duration_ms=7,
        bottleneck_profile={"slow": "tier-sentinel"},
    )
    loop.incumbent = loop.incumbent.model_copy(
        update={
            "tier_outcomes": (tier,),
            "failure_summary": "incumbent-sentinel",
            "metrics": loop.incumbent.metrics.model_copy(
                update={
                    "behavior_descriptors": {"family": "rule"},
                    "diagnostics_ref": "metrics-sentinel",
                }
            ),
        }
    )
    sealed = SealedFileHoldoutEvaluator(
        demo.prepare_sealed(tmp_path),
        quota_path=tmp_path / "q",
        max_queries=4,
        experiment_id="study",
        objective="accuracy",
    )
    await FairBudgetBenchmarkHarness(loop, sealed, objective="accuracy").run_blind_test(
        comparison_id="study", dev_suite_id="dev", holdout_window_id="messages-v1"
    )
    for phase in ("prepare", "propose"):
        for arm in ("single_shot", "best_of_n"):
            blind = [c for p, c in contexts if p == phase and f"/{arm}/" in c.operation_id]
            assert len(blind) == (1 if arm == "single_shot" else 3)
            for ctx in blind:
                assert "sentinel" not in ctx.model_dump_json()
                assert (
                    ctx.parent.metrics
                    is ctx.parent.eval_run_id
                    is ctx.parent.failure_summary
                    is None
                )
                assert not (
                    ctx.feedback or ctx.parent.tier_outcomes or ctx.siblings or ctx.sibling_payloads
                )
                assert ctx.parent_payload == loop.codec.payload(loop.incumbent)
        reflective = [
            c for p, c in contexts if p == phase and "/reflective_evolution/" in c.operation_id
        ]
        assert reflective[0].parent.tier_outcomes == (tier,)
        assert reflective[0].parent.metrics == loop.incumbent.metrics
        assert reflective[0].feedback == "incumbent-sentinel"
        assert any(
            n.failure_summary == "failed-sibling-sentinel" and n.candidate_id in c.sibling_payloads
            for c in reflective
            for n in c.siblings
        )
