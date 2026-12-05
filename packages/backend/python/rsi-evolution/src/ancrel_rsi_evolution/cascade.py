"""Development evidence and optional aggregate-only adjudication of a frozen winner."""

import hashlib
import json
from time import monotonic
from typing import Self

from ancrel_rsi_kernel.models import (
    EvaluationRun,
    EvaluationTierSummary,
    PerCaseOutcome,
    TrustLevel,
    Verdict,
)

from .budget import total
from .models import (
    CandidateEvaluation,
    CandidateNode,
    CascadeConfig,
    CascadeEvaluationResult,
    CascadeTierOutcome,
    CounterexampleTrace,
    FrozenHoldoutRequest,
    MetricVector,
    Tier,
)
from .ports import DevelopmentTier, SealedHoldoutEvaluator, StatefulScenario

_VETO = "short_circuited_by_tier0_veto"


def _skipped(tier: Tier, reason: str) -> CascadeTierOutcome:
    return CascadeTierOutcome(
        tier=tier,
        verdict="not_evaluated",
        trust_level="none",
        short_circuited=True,
        reason_code=reason,
        duration_ms=0,
    )


def _effective_verdict(outcome: CascadeTierOutcome) -> Verdict:
    if outcome.verdict == "passed" and outcome.trust_level != "verified":
        return "not_evaluated" if outcome.trust_level == "none" else "untrusted"
    return outcome.verdict


class CascadeEvaluator:
    def __init__(
        self,
        config: CascadeConfig,
        *,
        tier0: DevelopmentTier,
        tier1: DevelopmentTier,
        sealed: SealedHoldoutEvaluator,
        scenario: StatefulScenario | None = None,
    ) -> None:
        self.config = config
        self._tier0, self._tier1 = tier0, tier1
        self._sealed, self._scenario = sealed, scenario

    @classmethod
    def from_config(
        cls,
        config: CascadeConfig,
        *,
        tier0: DevelopmentTier,
        tier1: DevelopmentTier,
        sealed: SealedHoldoutEvaluator,
        scenario: StatefulScenario | None = None,
    ) -> Self:
        return cls(config, tier0=tier0, tier1=tier1, sealed=sealed, scenario=scenario)

    async def evaluate_cascade(
        self,
        candidate: CandidateNode,
        *,
        operation_id: str,
        holdout: FrozenHoldoutRequest | None = None,
    ) -> CascadeEvaluationResult:
        first = await self._tier0(candidate, operation_id=operation_id + "/tier0", scenario=None)
        if first.tier != "tier0_invariants" or first.short_circuited:
            raise ValueError("Expected executed Tier-0 verifier evidence")
        metrics = first.metrics or MetricVector(hard_invariants_passed=True, objectives=())
        first_verdict = _effective_verdict(first)
        veto = (
            first_verdict != "passed"
            or not metrics.hard_invariants_passed
            or bool(first.counterexamples)
        )
        if veto:
            metrics = metrics.model_copy(update={"hard_invariants_passed": False})
            # A callback can veto without providing a reproducible case. Identify its
            # suite-level decision explicitly, including the verdict the verifier returned.
            traces = first.counterexamples
            if first_verdict == "passed":
                first_verdict = "failed"
            if first_verdict == "failed" and not traces:
                traces = (
                    CounterexampleTrace(
                        case_id=self.config.tiers[0].suite_id,
                        invariant_name=first.reason_code or "tier0_veto",
                        summary="Verifier did not establish hard invariants",
                        details={"verdict": first.verdict, "trust_level": first.trust_level},
                    ),
                )
            first = first.model_copy(
                update={"verdict": first_verdict, "metrics": metrics, "counterexamples": traces}
            )
            second = _skipped("tier1_dev_benchmark", _VETO)
            third = _skipped("tier2_sealed_holdout", _VETO)
            verdict: Verdict = "failed"
        else:
            second = await self._tier1(
                candidate, operation_id=operation_id + "/tier1", scenario=self._scenario
            )
            if second.tier != "tier1_dev_benchmark" or second.short_circuited:
                raise ValueError("Expected executed Tier-1 benchmark evidence")
            verdict = _effective_verdict(second)
            if second.metrics:
                if not second.metrics.hard_invariants_passed:
                    raise ValueError("Tier-1 metrics contradict the passing Tier-0 verifier")
                costs = [m.cost_metrics for m in (metrics, second.metrics) if m.cost_metrics]
                metrics = second.metrics.model_copy(
                    update={
                        "cost_metrics": total(*costs) if costs else None,
                    }
                )
            third = await self._sealed_outcome(candidate, verdict, holdout)
            if not third.short_circuited:
                verdict = third.verdict
            elif verdict == "passed":
                # The development winner is selectable, but has no full release evaluation.
                verdict = "not_evaluated"
        tiers = (first, second, third)
        run = self._evaluation_run(candidate, operation_id, holdout, tiers, verdict)
        return CascadeEvaluationResult(
            eval_run=run,
            tier_outcomes=tiers,
            aggregate_metrics=metrics,
            veto_reason=_VETO if veto else None,
        )

    async def _sealed_outcome(
        self,
        candidate: CandidateNode,
        development_verdict: Verdict,
        holdout: FrozenHoldoutRequest | None,
    ) -> CascadeTierOutcome:
        if holdout is None:
            return _skipped("tier2_sealed_holdout", "development_search_only")
        if development_verdict != "passed":
            return _skipped("tier2_sealed_holdout", "development_benchmark_not_passed")
        if candidate.artifact_sha256 != holdout.candidate_digest:
            raise ValueError("Holdout request differs from the frozen candidate")
        started = monotonic()
        sealed = await self._sealed.evaluate_holdout(
            holdout.candidate_digest,
            holdout.artifact_uri,
            holdout.incumbent_digest,
            holdout.holdout_window_id,
            reference_digests=holdout.reference_digests,
        )
        if (sealed.candidate_digest, sealed.holdout_window_id) != (
            holdout.candidate_digest,
            holdout.holdout_window_id,
        ):
            raise ValueError("Sealed receipt differs from the frozen request")
        verdict = sealed.verdict
        trust: TrustLevel = (
            "none"
            if verdict == "not_evaluated"
            else "untrusted"
            if verdict == "untrusted"
            else "verified"
        )
        return CascadeTierOutcome(
            tier="tier2_sealed_holdout",
            verdict=verdict,
            trust_level=trust,
            sealed_summary=sealed,
            duration_ms=int((monotonic() - started) * 1000),
        )

    def _evaluation_run(
        self,
        candidate: CandidateNode,
        operation_id: str,
        holdout: FrozenHoldoutRequest | None,
        tiers: tuple[CascadeTierOutcome, ...],
        verdict: Verdict,
    ) -> EvaluationRun:
        summaries = []
        cases: dict[str, PerCaseOutcome] = {}
        for spec, outcome in zip(self.config.tiers, tiers, strict=True):
            # Tier callbacks report aggregate results and any individual counterexamples.
            # Use the suite identity for aggregate evidence, including the sealed verdict.
            violations: dict[str, set[str]] = {}
            for trace in outcome.counterexamples:
                violations.setdefault(trace.case_id, set()).add(trace.invariant_name)
            if not violations and not outcome.short_circuited:
                violations[spec.suite_id] = set()
            for name, failed in violations.items():
                case = PerCaseOutcome(
                    case_id=name,
                    verdict="failed" if failed else _effective_verdict(outcome),
                    trust_level=outcome.trust_level,
                    violations=sorted(failed),
                )
                if name in cases and cases[name] != case:
                    raise ValueError("Conflicting evidence for the same case")
                cases[name] = case
            summaries.append(
                EvaluationTierSummary(
                    tier=outcome.tier,
                    case_ids=sorted(violations),
                    coverage=int(bool(violations) and outcome.verdict != "not_evaluated"),
                )
            )
        fingerprint = hashlib.sha256(
            json.dumps(
                [
                    self.config.model_dump(mode="json"),
                    holdout.model_dump(mode="json") if holdout else None,
                ],
                sort_keys=True,
                separators=(",", ":"),
            ).encode()
        ).hexdigest()
        trust_order = ("none", "untrusted", "partial", "verified")
        return EvaluationRun(
            eval_run_id=operation_id,
            candidate_digest=candidate.artifact_sha256,
            input_fingerprint=fingerprint,
            verdict=verdict,
            trust_level=min(
                (t.trust_level for t in tiers if not t.short_circuited), key=trust_order.index
            ),
            tiers=summaries,
            outcomes=[cases[k] for k in sorted(cases)],
            unique_case_count=len(cases),
            violations=sorted({v for case in cases.values() for v in case.violations}),
        )

    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        result = await self.evaluate_cascade(candidate, operation_id=operation_id)
        feedback = json.dumps(
            {
                "counterexamples": [
                    trace.model_dump(mode="json")
                    for tier in result.tier_outcomes
                    for trace in tier.counterexamples
                ],
                "bottleneck_profile": result.tier_outcomes[1].bottleneck_profile,
                "veto_reason": result.veto_reason,
            },
            sort_keys=True,
        )
        return CandidateEvaluation(
            eval_run_id=result.eval_run.eval_run_id,
            verdict="failed" if result.veto_reason else _effective_verdict(result.tier_outcomes[1]),
            tier_outcomes=result.tier_outcomes,
            metrics=result.aggregate_metrics,
            feedback=feedback,
        )
