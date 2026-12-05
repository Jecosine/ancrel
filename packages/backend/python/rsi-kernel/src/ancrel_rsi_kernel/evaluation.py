"""Freeze suite membership, evaluate each case once, and apply versioned release policy."""

from collections.abc import Callable, Iterable
from functools import partial
from typing import Concatenate

from .models import (
    ApprovalPolicyConfig,
    EvaluationRun,
    EvaluationSuite,
    EvaluationTierSummary,
    FrozenEvalContext,
    PerCaseOutcome,
    ReleasePreview,
    TrustLevel,
    Verdict,
)
from .ports import Evaluator, EvidenceAdapter, SandboxRunner
from .ports.commit import PolicyDecision
from .storage import InvalidRequestError, canonical, digest, new_id

DEFAULT_TIERS = ("incremental", "scope_guard", "historical_guard")
TIERS = DEFAULT_TIERS


def _check_tiers(order: tuple[str, ...]) -> None:
    if not order or len(set(order)) != len(order) or not all(order):
        raise InvalidRequestError("Evaluation tiers must be nonempty and unique")


def evaluation_digest(run: EvaluationRun) -> str:
    # The wire vectors encode integral ratios as JSON integers.
    record = run.model_dump(mode="json")
    for tier in record["tiers"]:
        if tier["coverage"].is_integer():
            tier["coverage"] = int(tier["coverage"])
    return digest(canonical(record))


def _fingerprint(suites: list[EvaluationSuite]) -> str:
    return digest(canonical([suite.model_dump() for suite in suites]))


class _TierMethod[**P, R]:
    """Keep the class-level API and supply the configured order on instance calls."""

    def __init__(self, method: Callable[Concatenate["EvalGate", P], R]) -> None:
        self.method = method

    def __get__(self, obj: "EvalGate | None", owner: type["EvalGate"]) -> Callable[P, R]:
        return partial(self.method, obj or owner())


class EvalGate:
    def __init__(self, tier_order: tuple[str, ...] = DEFAULT_TIERS) -> None:
        _check_tiers(tier_order)
        self.tier_order = tier_order

    @_TierMethod
    async def evaluate(
        self: "EvalGate",
        /,
        scope_id: str,
        target_ref: str,
        candidate_digest: str,
        evidence: EvidenceAdapter,
        evaluator: Evaluator,
        sandbox: SandboxRunner,
        *,
        tier_order: tuple[str, ...] | None = None,
    ) -> EvaluationRun:
        suites = evidence.select_suites(scope_id, target_ref)
        tier_order = self.tier_order if tier_order is None else tier_order
        gate = EvalGate(tier_order)
        expected = gate.freeze_inputs(suites, candidate_digest)
        frozen = evidence.freeze_inputs(suites, candidate_digest)
        if frozen != expected:
            raise InvalidRequestError("Evidence adapter changed the frozen inputs")
        run = await evaluator.evaluate(frozen, sandbox)
        if (
            run.candidate_digest != candidate_digest
            or run.input_fingerprint != expected.input_fingerprint
        ):
            raise InvalidRequestError("Evaluator reported different frozen inputs")
        derived = gate.summarize(expected, run.outcomes)
        if {t.tier: set(t.case_ids) for t in derived.tiers} != {
            t.tier: set(t.case_ids) for t in run.tiers
        }:
            raise InvalidRequestError("Evaluator changed tier membership")
        validate_evidence(run, tier_order=tier_order)
        return run

    @_TierMethod
    def freeze_inputs(
        self: "EvalGate",
        /,
        suites: list[EvaluationSuite],
        candidate_digest: str,
        *,
        tier_order: tuple[str, ...] | None = None,
    ) -> FrozenEvalContext:
        tier_order = self.tier_order if tier_order is None else tier_order
        _check_tiers(tier_order)
        if any(s.tier not in tier_order for s in suites) or len(
            {s.suite_id for s in suites}
        ) != len(suites):
            raise InvalidRequestError("Unknown evaluation tier or duplicate suite identifier")
        frozen = [
            s.model_copy(update={"case_ids": sorted(set(s.case_ids))})
            for s in sorted(suites, key=lambda s: (tier_order.index(s.tier), s.suite_id))
        ]
        return FrozenEvalContext(
            suites=frozen, candidate_digest=candidate_digest, input_fingerprint=_fingerprint(frozen)
        )

    @_TierMethod
    def summarize(
        self: "EvalGate",
        /,
        ctx: FrozenEvalContext,
        outcomes: Iterable[PerCaseOutcome],
        *,
        eval_run_id: str | None = None,
        tier_order: tuple[str, ...] | None = None,
    ) -> EvaluationRun:
        tier_order = self.tier_order if tier_order is None else tier_order
        _check_tiers(tier_order)
        if any(s.tier not in tier_order for s in ctx.suites):
            raise InvalidRequestError("Unknown frozen evaluation tier")
        if _fingerprint(ctx.suites) != ctx.input_fingerprint:
            raise InvalidRequestError("Frozen evaluation inputs were modified")
        memberships = {
            tier: sorted({case for s in ctx.suites if s.tier == tier for case in s.case_ids})
            for tier in tier_order
        }
        expected = {case for ids in memberships.values() for case in ids}
        cases: dict[str, PerCaseOutcome] = {}
        for outcome in outcomes:
            if outcome.case_id not in expected or outcome.case_id in cases:
                raise InvalidRequestError("Unexpected or duplicate evaluation outcome")
            if outcome.trust_level == "none" and outcome.verdict != "not_evaluated":
                outcome = outcome.model_copy(update={"verdict": "not_evaluated"})
            elif outcome.verdict == "passed" and outcome.trust_level != "verified":
                outcome = outcome.model_copy(update={"verdict": "untrusted"})
            elif outcome.verdict == "passed" and outcome.violations:
                outcome = outcome.model_copy(update={"verdict": "failed"})
            cases[outcome.case_id] = outcome
        for case in expected - cases.keys():
            cases[case] = PerCaseOutcome(
                case_id=case,
                verdict="not_evaluated",
                trust_level="none",
                violations=["missing_evidence"],
            )
        summaries = [
            EvaluationTierSummary(
                tier=tier,
                case_ids=ids,
                coverage=sum(cases[k].verdict != "not_evaluated" for k in ids) / len(ids)
                if ids
                else 0,
            )
            for tier, ids in memberships.items()
        ]
        verdicts = {case.verdict for case in cases.values()}
        verdict: Verdict = "passed"
        trust: TrustLevel = "verified"
        if "untrusted" in verdicts or any(
            c.trust_level in ("partial", "untrusted") for c in cases.values()
        ):
            verdict, trust = "untrusted", "untrusted"
        elif "not_evaluated" in verdicts or not all(memberships.values()):
            verdict, trust = "not_evaluated", "none"
        elif "failed" in verdicts:
            verdict = "failed"
        violations = {v for case in cases.values() for v in case.violations}
        if not all(memberships.values()):
            violations.add("empty_tier")
        return EvaluationRun(
            eval_run_id=eval_run_id or new_id(),
            candidate_digest=ctx.candidate_digest,
            input_fingerprint=ctx.input_fingerprint,
            verdict=verdict,
            trust_level=trust,
            tiers=summaries,
            outcomes=[cases[k] for k in sorted(cases)],
            unique_case_count=len(cases),
            violations=sorted(violations),
        )

    @_TierMethod
    def validate_evidence(
        self: "EvalGate", /, run: EvaluationRun, *, tier_order: tuple[str, ...] | None = None
    ) -> None:
        validate_evidence(run, tier_order=self.tier_order if tier_order is None else tier_order)


def validate_evidence(run: EvaluationRun, *, tier_order: tuple[str, ...] = DEFAULT_TIERS) -> None:
    """Reject optimistic or inconsistent reports at the adapter boundary."""
    gate = EvalGate(tier_order)
    if sorted(t.tier for t in run.tiers) != sorted(tier_order):
        raise InvalidRequestError("Expected all configured evaluation tiers")
    suites = [EvaluationSuite(suite_id=t.tier, tier=t.tier, case_ids=t.case_ids) for t in run.tiers]
    derived = gate.summarize(gate.freeze_inputs(suites, run.candidate_digest), run.outcomes)
    cases = {c.case_id: c for c in run.outcomes}
    if (
        derived.unique_case_count != run.unique_case_count
        or {c.case_id: c for c in derived.outcomes} != cases
        or {t.tier: t.coverage for t in run.tiers} != {t.tier: t.coverage for t in derived.tiers}
        or (
            run.verdict == "passed"
            and (derived.verdict != "passed" or run.trust_level != "verified" or run.violations)
        )
        or (
            derived.verdict in ("untrusted", "not_evaluated")
            and run.verdict in ("passed", "failed")
        )
    ):
        raise InvalidRequestError("Evaluation summary does not match evidence")


class VersionedApprovalPolicy:
    def __init__(
        self,
        config: ApprovalPolicyConfig | None = None,
        *,
        tier_order: tuple[str, ...] = DEFAULT_TIERS,
    ) -> None:
        _check_tiers(tier_order)
        self.tier_order = tier_order
        self.config = config or ApprovalPolicyConfig(
            policy_version="default-v1",
            min_coverage=1.0,
            max_failed_cases=0,
            allow_unverified_with_ack=False,
        )

    @property
    def policy_version(self) -> str:
        return self.config.policy_version

    def check_release(
        self, preview: ReleasePreview, eval_result: EvaluationRun, ack_unverified: bool
    ) -> PolicyDecision:
        validate_evidence(eval_result, tier_order=self.tier_order)
        failed = sum(case.verdict == "failed" for case in eval_result.outcomes)
        if (
            preview.eval_run_id != eval_result.eval_run_id
            or preview.eval_verdict_digest != evaluation_digest(eval_result)
            or preview.material_sha256 != eval_result.candidate_digest
            or preview.eval_verdict != eval_result.verdict
        ):
            return PolicyDecision(allowed=False, reason="Evaluation differs from preview")
        if failed > self.config.max_failed_cases or (
            eval_result.verdict == "failed" and not failed
        ):
            return PolicyDecision(allowed=False, reason="Failure budget exceeded")
        if any(t.coverage < self.config.min_coverage for t in eval_result.tiers):
            return PolicyDecision(allowed=False, reason="Coverage below policy minimum")
        if eval_result.verdict in ("not_evaluated", "untrusted") and not (
            self.config.allow_unverified_with_ack and ack_unverified is True
        ):
            return PolicyDecision(allowed=False, reason="Policy blocks unverified evidence")
        return PolicyDecision(allowed=True, reason="Policy criteria satisfied")
