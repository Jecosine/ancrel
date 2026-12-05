"""Compose solver evidence while the host controls which frozen winner can reach the judge."""

from ancrel_rsi_evolution.budget import total
from ancrel_rsi_evolution.models import (
    CASCADE_TIER_ORDER,
    CandidateEvaluation,
    CandidateNode,
    CascadeEvaluationResult,
    CascadeTierOutcome,
    FrozenHoldoutRequest,
    HoldoutResult,
    Tier,
)
from ancrel_rsi_evolution.ports import (
    CandidateEvaluator,
    CascadeEvaluatorPort,
    DevelopmentTier,
    SealedHoldoutEvaluator,
)
from ancrel_rsi_kernel.errors import InvariantVetoedError, SandboxCapabilityUnavailableError
from ancrel_rsi_kernel.models import (
    EvaluationRun,
    EvaluationTierSummary,
    PerCaseOutcome,
    TrustLevel,
    Verdict,
)
from ancrel_rsi_kernel.storage import canonical, digest


class DisabledJudge:
    max_queries = 0
    remaining_queries = 0

    async def evaluate_holdout(
        self,
        candidate_digest: str,
        artifact_uri: str,
        incumbent_digest: str,
        holdout_window_id: str,
        *,
        reference_digests: tuple[str, ...] = (),
    ) -> HoldoutResult:
        raise SandboxCapabilityUnavailableError("No sealed judge allocated for this operation")


def evidence(
    node: CandidateNode,
    operation: str,
    outcomes: list[CascadeTierOutcome],
    trust: TrustLevel,
    verdict: Verdict,
) -> EvaluationRun:
    tiers = []
    cases: dict[str, PerCaseOutcome] = {}
    for outcome in outcomes:
        ids = outcome.bottleneck_profile.get("case_ids")
        expected = [str(i) for i in ids] if isinstance(ids, list) else []
        completed = outcome.bottleneck_profile.get("completed", 0)
        seen = expected[:completed] if type(completed) is int else []
        failures = {e.case_id: e.invariant_name for e in outcome.counterexamples}
        if outcome.sealed_summary is not None:
            expected = [outcome.sealed_summary.holdout_window_id]
            seen = expected if outcome.sealed_summary.sample_count else []
        for key in dict.fromkeys([*seen, *failures]):
            cases[key] = PerCaseOutcome(
                case_id=key,
                verdict="failed"
                if key in failures
                else outcome.verdict
                if outcome.sealed_summary
                else "passed",
                trust_level=outcome.trust_level,
                violations=[failures[key]] if key in failures else [],
            )
        tiers.append(
            EvaluationTierSummary(
                tier=outcome.tier,
                case_ids=expected,
                coverage=len(set(seen) | set(failures)) / len(expected) if expected else 0,
            )
        )
    return EvaluationRun(
        eval_run_id=operation,
        candidate_digest=node.artifact_sha256,
        input_fingerprint=digest(
            canonical([t.model_dump(mode="json", exclude={"coverage"}) for t in tiers])
        ),
        verdict=verdict,
        trust_level=trust,
        tiers=tiers,
        outcomes=list(cases.values()),
        unique_case_count=len(cases),
        violations=[e.invariant_name for o in outcomes for e in o.counterexamples],
    )


class SolverEvaluation(CandidateEvaluator):
    def __init__(
        self,
        tier0: DevelopmentTier,
        tier1: DevelopmentTier,
        *,
        local: bool,
        cascade: CascadeEvaluatorPort | None,
        sealed: SealedHoldoutEvaluator | None,
    ) -> None:
        self.tiers = (tier0, tier1)
        self.local = local
        self.cascade = cascade
        self.sealed = sealed

    async def report(
        self, node: CandidateNode, operation_id: str, holdout: FrozenHoldoutRequest | None = None
    ) -> CascadeEvaluationResult:
        if holdout and (
            holdout.candidate_digest != node.artifact_sha256
            or holdout.artifact_uri != node.draft_ref
        ):
            raise InvariantVetoedError("Sealed request does not match the frozen artifact")
        if self.cascade:
            report = await self.cascade.evaluate_cascade(
                node, operation_id=operation_id, holdout=holdout
            )
        else:
            outcomes: list[CascadeTierOutcome] = []
            trust: TrustLevel = "untrusted" if self.local else "verified"
            reason = None
            for tier, run in zip(CASCADE_TIER_ORDER, self.tiers, strict=False):
                if reason:
                    outcomes.append(self.skip(tier, reason))
                    continue
                outcome = await run(node, operation_id=operation_id, scenario=None)
                outcomes.append(outcome)
                if outcome.verdict != "passed":
                    reason = (
                        "short_circuited_by_tier0_veto"
                        if tier == "tier0_invariants"
                        else "short_circuited_by_tier1_veto"
                    )
            if holdout and reason is None:
                if self.sealed is None:
                    raise SandboxCapabilityUnavailableError("No sealed judge configured")
                sealed = await self.sealed.evaluate_holdout(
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
                    raise InvariantVetoedError("Sealed receipt binding mismatch")
                outcomes.append(
                    CascadeTierOutcome(
                        tier="tier2_sealed_holdout",
                        verdict=sealed.verdict,
                        sealed_summary=sealed,
                        trust_level=trust,
                        duration_ms=0,
                    )
                )
            else:
                outcomes.append(self.skip("tier2_sealed_holdout", reason or "development_only"))
            measured = [o.metrics for o in outcomes if o.metrics]
            metrics = measured[-1].model_copy(
                update={
                    "cost_metrics": total(*(m.cost_metrics for m in measured if m.cost_metrics)),
                    "hard_invariants_passed": outcomes[0].verdict == "passed",
                }
            )
            failures = [o for o in outcomes if o.verdict == "failed"]
            verdict = "failed" if failures else outcomes[-1].verdict if holdout else "not_evaluated"
            report = CascadeEvaluationResult(
                eval_run=evidence(node, operation_id, outcomes, trust, verdict),
                tier_outcomes=tuple(outcomes),
                aggregate_metrics=metrics,
                veto_reason=reason,
            )
        if report.eval_run.candidate_digest != node.artifact_sha256:
            raise InvariantVetoedError("Evaluation measured another artifact")
        if self.local:
            report = report.model_copy(
                update={
                    "tier_outcomes": tuple(
                        o.model_copy(update={"trust_level": "untrusted"})
                        for o in report.tier_outcomes
                    ),
                    "eval_run": report.eval_run.model_copy(update={"trust_level": "untrusted"}),
                }
            )
        return report

    def skip(self, tier: Tier, reason: str) -> CascadeTierOutcome:
        return CascadeTierOutcome(
            tier=tier,
            verdict="not_evaluated",
            reason_code=reason,
            short_circuited=True,
            duration_ms=0,
            trust_level="untrusted" if self.local else "none",
        )

    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        report = await self.report(candidate, operation_id)
        return self.development_result(report)

    @staticmethod
    def development_result(report: CascadeEvaluationResult) -> CandidateEvaluation:
        return CandidateEvaluation(
            eval_run_id=report.eval_run.eval_run_id,
            verdict="passed"
            if all(o.verdict == "passed" for o in report.tier_outcomes[:2])
            else "failed",
            tier_outcomes=report.tier_outcomes,
            metrics=report.aggregate_metrics,
            feedback=report.veto_reason or "",
        )
