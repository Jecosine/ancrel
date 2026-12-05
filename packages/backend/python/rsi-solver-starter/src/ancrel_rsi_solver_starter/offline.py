"""Structural inputs for seeded search, independent of the machine doing the timing."""

from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.code_mutators import ProfileGuidedCodeMutator
from ancrel_rsi_evolution.errors import BudgetExhaustedError
from ancrel_rsi_evolution.models import (
    BudgetUsage,
    CandidateEvaluation,
    CandidateNode,
    CascadeTierOutcome,
    MetricVector,
    ModelRequest,
    MutationContext,
    ProfileHotspot,
)
from ancrel_rsi_evolution.ports import CandidateEvaluator

from .tiers import PRODUCTION, SCHEDULER

# Two independent executions per tier on two development tiers, plus host wall overhead.
EVALUATION_CEILING = usage(cpu=4 * (PRODUCTION.max_cpu_seconds or 0), wall=65, evaluations=1)


def structural_metrics(metrics: MetricVector) -> MetricVector:
    return metrics.model_copy(
        update={
            "objectives": tuple(o for o in metrics.objectives if o.name == "optimality_gap"),
            "behavior_descriptors": {
                k: v for k, v in metrics.behavior_descriptors.items() if k == "search_family"
            },
            "cost_metrics": None,
        }
    )


def structural_tier(tier: CascadeTierOutcome) -> CascadeTierOutcome:
    profile = {
        k: v
        for k, v in tier.bottleneck_profile.items()
        if k in ("case_ids", "completed", "largest_gaps", "evaluation_feedback")
    }
    worst = profile.get("largest_gaps")
    if isinstance(worst, list):
        # Each verified case ran solve twice. No timing sample enters the seeded request.
        profile["hotspots"] = [
            ProfileHotspot(
                path=SCHEDULER,
                function="solve",
                case_id=str(row["case_id"]),
                calls=2,
                cpu_seconds=0,
            ).model_dump(mode="json")
            for row in worst
            if isinstance(row, dict) and isinstance(row.get("case_id"), str)
        ]
    return tier.model_copy(
        update={
            "metrics": structural_metrics(tier.metrics) if tier.metrics else None,
            "duration_ms": 0,
            "bottleneck_profile": profile,
        }
    )


def structural_node(node: CandidateNode) -> CandidateNode:
    return node.model_copy(
        update={
            "metrics": structural_metrics(node.metrics) if node.metrics else None,
            "tier_outcomes": tuple(structural_tier(t) for t in node.tier_outcomes),
        }
    )


class OfflineCodeMutator(ProfileGuidedCodeMutator):
    def prepare_request(
        self, ctx: MutationContext, ceiling: BudgetUsage | None = None
    ) -> ModelRequest:
        return super().prepare_request(
            ctx.model_copy(
                update={
                    "parent": structural_node(ctx.parent),
                    "siblings": tuple(structural_node(n) for n in ctx.siblings),
                }
            ),
            ceiling,
        )


class OfflineComparisonEvaluator:
    """Run the physical evaluator; charge each comparison arm the same reserved slot."""

    def __init__(self, evaluator: CandidateEvaluator) -> None:
        self.evaluator = evaluator

    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        result = await self.evaluator.evaluate(candidate, operation_id=operation_id)
        measured = result.metrics.cost_metrics
        if measured and any(
            getattr(measured, k) > getattr(EVALUATION_CEILING, k) for k in BudgetUsage.model_fields
        ):
            raise BudgetExhaustedError("Physical evaluation exceeded the comparison slot")
        return result.model_copy(
            update={
                "metrics": structural_metrics(result.metrics).model_copy(
                    update={"cost_metrics": EVALUATION_CEILING}
                ),
                "tier_outcomes": tuple(structural_tier(t) for t in result.tier_outcomes),
            }
        )
