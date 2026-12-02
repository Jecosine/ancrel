"""Offline rendering oracle with immutable case inputs and expected summaries."""

from collections.abc import Callable
from dataclasses import asdict, dataclass
from typing import Literal

from ancrel_rsi_kernel.models import (
    EvaluationRun,
    EvaluationSuite,
    EvaluationTierSummary,
    FrozenEvalContext,
    PerCaseOutcome,
    TrustLevel,
    Verdict,
)
from ancrel_rsi_kernel.ports import SandboxRunner
from ancrel_task_runtime.models import JsonObject

from .ontology import VARIABLE, PromptOntologyAdapter, canonical, digest

Profile = Literal["verified", "not_evaluated", "untrusted"]


@dataclass(frozen=True)
class Case:
    case_id: str
    tier: str
    topic: str
    status: str
    next_step: str = ""

    def render(self, template: str) -> str:
        inputs = {"topic": self.topic, "status": self.status, "next_step": self.next_step}
        return VARIABLE.sub(lambda m: inputs.get(m[1], ""), template).strip()

    def expected(self) -> str:
        return f"{self.topic} — {self.status}\n{self.next_step}".strip()


CASES = (
    Case("ink", "incremental", "Ink refill", "Reserved", "Collect at noon."),
    Case("lamp", "incremental", "Desk lamp", "Flickers", "Try the spare cable."),
    Case("atlas", "incremental", "Pocket atlas", "Page missing", "Send page four."),
    Case("wheel", "incremental", "Cart wheel", "Squeaks", "Book a tune-up."),
    Case("seed", "incremental", "Seed kit", "Queued", "Check the sprout tray."),
    Case("badge", "incremental", "Maker badge", "Ready", "Bring the pickup slip."),
    Case("clock", "scope_guard", "Studio clock", "Adjusted"),
    Case("mat", "scope_guard", "Cutting mat", "Arrived"),
    Case("tray", "scope_guard", "Sorting tray", "Stored"),
    Case("felt", "scope_guard", "Felt sheet", "Replaced"),
    Case("cafe", "historical_guard", "Café board", "Prêt"),
    Case("bell", "historical_guard", "Bell #2", "Quiet (checked)"),
)
TIERS = ("incremental", "scope_guard", "historical_guard")
INDEX = {case.case_id: case for case in CASES}


class PromptEvidenceEvaluator:
    def __init__(
        self, load_candidate: Callable[[str], JsonObject], profile: Profile = "verified"
    ) -> None:
        if profile not in ("verified", "not_evaluated", "untrusted"):
            raise ValueError("Unknown evidence profile")
        self.load_candidate = load_candidate
        self.profile = profile

    def select_suites(self, scope_id: str, target_ref: str) -> list[EvaluationSuite]:
        return [
            EvaluationSuite(
                suite_id=f"support-{tier}",
                tier=tier,
                case_ids=[c.case_id for c in CASES if c.tier == tier],
            )
            for tier in TIERS
        ]

    def freeze_inputs(
        self, suites: list[EvaluationSuite], candidate_digest: str
    ) -> FrozenEvalContext:
        fingerprint = digest(
            canonical(
                {
                    "suites": [s.model_dump() for s in suites],
                    "cases": [asdict(INDEX[i]) for s in suites for i in s.case_ids],
                    "renderer": "support-v1",
                    "profile": self.profile,
                }
            )
        )
        return FrozenEvalContext(
            suites=suites, candidate_digest=candidate_digest, input_fingerprint=fingerprint
        )

    async def evaluate(self, ctx: FrozenEvalContext, sandbox: SandboxRunner) -> EvaluationRun:
        if self.freeze_inputs(ctx.suites, ctx.candidate_digest) != ctx:
            raise ValueError("Frozen evaluation inputs changed")
        candidate = self.load_candidate(ctx.candidate_digest)
        if PromptOntologyAdapter().compute_digest(candidate) != ctx.candidate_digest:
            raise ValueError("Candidate digest mismatch")
        outcomes: dict[str, PerCaseOutcome] = {}
        trust: TrustLevel = (
            "verified"
            if self.profile == "verified"
            else "none"
            if self.profile == "not_evaluated"
            else "untrusted"
        )
        for case_id in dict.fromkeys(i for suite in ctx.suites for i in suite.case_ids):
            case = INDEX[case_id]
            result = case.render(str(candidate["system.md"]))
            verdict: Verdict
            if self.profile == "verified":
                verdict = "passed" if result == case.expected() else "failed"
            else:
                verdict = self.profile
            issues = {
                "not_evaluated": ["evaluation_skipped"],
                "untrusted": ["unverified_evidence"],
                "failed": ["summary_mismatch"],
                "passed": [],
            }[verdict]
            outcomes[case_id] = PerCaseOutcome(
                case_id=case_id, verdict=verdict, trust_level=trust, violations=issues
            )
        if not outcomes:
            raise ValueError("No evidence cases selected")
        total: Verdict = (
            self.profile
            if self.profile != "verified"
            else "failed"
            if any(o.verdict == "failed" for o in outcomes.values())
            else "passed"
        )
        return EvaluationRun(
            eval_run_id="eval-" + digest(canonical(ctx.model_dump())),
            candidate_digest=ctx.candidate_digest,
            input_fingerprint=ctx.input_fingerprint,
            verdict=total,
            trust_level=trust,
            unique_case_count=len(outcomes),
            tiers=[
                EvaluationTierSummary(
                    tier=s.tier,
                    case_ids=s.case_ids,
                    coverage=0.0 if total == "not_evaluated" else 1.0,
                )
                for s in ctx.suites
            ],
            outcomes=list(outcomes.values()),
            violations=sorted({v for o in outcomes.values() for v in o.violations}),
        )
