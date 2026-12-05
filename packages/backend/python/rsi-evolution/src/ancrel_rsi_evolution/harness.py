"""Freeze all development winners before spending any sealed query."""

from typing import Literal

from .errors import HoldoutQueryLimitExceededError
from .loop import EvolutionLoop
from .map_elites import MapElitesArchive
from .models import (
    ArmId,
    BlindTestArmResult,
    BlindTestComparison,
    BudgetUsage,
    CandidateNode,
    Experiment,
    HoldoutResult,
    ModelRequest,
    MutationContext,
    MutationProposal,
)
from .mutators import ReflectiveDiffMutator
from .ports import SealedHoldoutEvaluator
from .providers import OfflineStubProvider

LiteralRecommendation = Literal[
    "promote_reflective", "keep_cheaper_baseline", "inconclusive_need_more_samples"
]

ARMS: tuple[ArmId, ...] = ("incumbent", "single_shot", "best_of_n", "reflective_evolution")


class _BlindMutator(ReflectiveDiffMutator):
    """Expose the accepted incumbent and its source in both phases, with no diagnostics."""

    def __init__(self, delegate: ReflectiveDiffMutator) -> None:
        super().__init__(delegate.provider, max_tokens=delegate.max_tokens)
        self.delegate = delegate
        self.operator_id = delegate.operator_id

    @staticmethod
    def _blind(ctx: MutationContext) -> MutationContext:
        parent = ctx.parent.model_copy(
            update={
                "failure_summary": None,
                "metrics": None,
                "tier_outcomes": (),
                "eval_run_id": None,
                "pareto_rank": None,
                "map_elites_cell": None,
                "is_pareto_frontier": False,
            }
        )
        return MutationContext(
            operation_id=ctx.operation_id,
            parent=parent,
            parent_payload=ctx.parent_payload,
            feedback="",
            rng_seed=ctx.rng_seed,
        )

    def prepare_request(
        self, ctx: MutationContext, ceiling: BudgetUsage | None = None
    ) -> ModelRequest:
        return self.delegate.prepare_request(self._blind(ctx), ceiling)

    async def propose_prepared(
        self, ctx: MutationContext, request: ModelRequest
    ) -> MutationProposal:
        return await self.delegate.propose_prepared(self._blind(ctx), request)


class FairBudgetBenchmarkHarness:
    def __init__(
        self,
        loop: EvolutionLoop,
        holdout: SealedHoldoutEvaluator,
        *,
        objective: str = "score",
        minimum_gain: float = 0,
    ) -> None:
        if not isinstance(loop.mutator, ReflectiveDiffMutator):
            raise ValueError("The four-arm comparison requires a common model-backed mutator")
        if minimum_gain < 0:
            raise ValueError("Minimum gain must be nonnegative")
        self.loop = loop
        self._mutator = loop.mutator
        self.holdout = holdout
        self.provider = loop.mutator.provider
        self.objective = objective
        self.minimum_gain = minimum_gain

    async def run_blind_test(
        self, *, comparison_id: str, dev_suite_id: str, holdout_window_id: str
    ) -> BlindTestComparison:
        base = self.loop
        if min(base.config.max_holdout_queries_per_experiment, self.holdout.remaining_queries) < 4:
            raise HoldoutQueryLimitExceededError("Four frozen winners require four sealed queries")
        winners: list[tuple[ArmId, Experiment, CandidateNode]] = []
        for arm in ARMS:
            config = base.config.model_copy(
                update={"experiment_id": f"{base.config.experiment_id}/{comparison_id}/{arm}"}
            )
            search = EvolutionLoop(
                config=config,
                incumbent=base.incumbent,
                codec=base.codec,
                evaluator=base.evaluator,
                mutator=_BlindMutator(self._mutator)
                if arm in ("single_shot", "best_of_n")
                else self._mutator,
                archive=MapElitesArchive.from_config(config.experiment_id, base.archive.config)
                if isinstance(base.archive, MapElitesArchive)
                else None,
                store=base.store,
                mutation_budget=base.mutation_budget,
                evaluation_budget=base.evaluation_budget,
                clock=(lambda: 0.0)
                if isinstance(self.provider, OfflineStubProvider)
                else base.clock,
            )
            exp = await search.run(arm=arm)
            frontier = search.archive.frontier()
            if not frontier or exp.best_candidate_id is None:
                raise ValueError("No feasible development winner")
            winner = next(n for n in frontier if n.candidate_id == exp.best_candidate_id)
            winners.append((arm, exp, winner))
        frozen = {arm: winner.artifact_sha256 for arm, _, winner in winners}
        results = []
        for arm, exp, winner in winners:
            references = (
                tuple(frozen[baseline] for baseline in ARMS[:-1])
                if arm == ARMS[-1]
                else (frozen["best_of_n"],)
            )
            result = await self.holdout.evaluate_holdout(
                winner.artifact_sha256,
                winner.draft_ref,
                base.incumbent.artifact_sha256,
                holdout_window_id,
                reference_digests=references,
            )
            if (
                result.candidate_digest != winner.artifact_sha256
                or result.holdout_window_id != holdout_window_id
            ):
                raise ValueError("Sealed receipt differs from frozen candidate or window")
            gain = self._gain(result, base.incumbent.artifact_sha256)
            results.append(
                BlindTestArmResult(
                    arm_id=arm,
                    winner_candidate_id=winner.candidate_id,
                    summary=f"Development evaluations: {exp.budget_usage.consumed_evaluations}",
                    consumed_budget=exp.budget_usage,
                    sealed_holdout=result,
                    cost_usd_per_unit_gain=exp.budget_usage.consumed_cost_usd / gain
                    if gain > 0
                    else None,
                )
            )
        return BlindTestComparison(
            comparison_id=comparison_id,
            model=self.provider.model_name,
            dev_suite_id=dev_suite_id,
            holdout_window_id=holdout_window_id,
            reproducibility_seed=base.config.seed,
            budget_limits=base.config.budget_limits,
            arms=tuple(results),
            recommendation=self._recommend(results),
        )

    def _gain(self, result: HoldoutResult, reference: str) -> float:
        return next(
            (
                c.paired_delta if c.direction == "maximize" else -c.paired_delta
                for c in result.comparisons
                if c.reference_digest == reference and c.objective == self.objective
            ),
            0.0,
        )

    def _recommend(self, results: list[BlindTestArmResult]) -> LiteralRecommendation:
        if (
            any(
                r.sealed_holdout.verdict not in ("passed", "failed")
                or r.sealed_holdout.sample_count < 2
                for r in results
            )
            or len({r.sealed_holdout.sample_count for r in results}) != 1
        ):
            return "inconclusive_need_more_samples"
        reflective = results[-1]
        bounds = {
            c.reference_digest: (c.ci_low, c.ci_high)
            if c.direction == "maximize"
            else (-c.ci_high, -c.ci_low)
            for c in reflective.sealed_holdout.comparisons
            if c.objective == self.objective
        }
        intervals = []
        # Promotion requires both an improvement over the incumbent and a return
        # on feedback beyond an equally funded independent search.
        baselines = [r for r in results if r.arm_id in ("incumbent", "best_of_n")]
        for baseline in baselines:
            pair = bounds.get(baseline.sealed_holdout.candidate_digest)
            if pair is None:
                return "inconclusive_need_more_samples"
            intervals.append(pair)
        if reflective.sealed_holdout.verdict == "passed" and all(
            lo > self.minimum_gain for lo, _ in intervals
        ):
            return "promote_reflective"
        if any(
            high <= self.minimum_gain
            and base.consumed_budget.consumed_cost_usd
            <= reflective.consumed_budget.consumed_cost_usd
            for (_, high), base in zip(intervals, baselines, strict=True)
        ):
            return "keep_cheaper_baseline"
        return "inconclusive_need_more_samples"
