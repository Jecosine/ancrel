"""Structured proposals containing only development evidence."""

import json
import random

from .errors import ModelProviderError
from .models import BudgetUsage, ModelMessage, ModelRequest, MutationContext, MutationProposal
from .ports import ModelProvider
from .providers import OfflineStubProvider, OpenAICompatibleProvider


class ReflectiveDiffMutator:
    operator_id = "reflective_diff"

    def __init__(self, provider: ModelProvider, *, max_tokens: int = 512) -> None:
        self.provider = provider
        self.max_tokens = max_tokens

    async def propose(self, ctx: MutationContext) -> MutationProposal:
        return await self.propose_prepared(ctx, self.prepare_request(ctx))

    def prepare_request(
        self, ctx: MutationContext, ceiling: BudgetUsage | None = None
    ) -> ModelRequest:
        # Exclude timestamps, transport IDs, sealed summaries and private artifact paths.
        def evidence() -> str:
            rows = []
            for node in (ctx.parent, *ctx.siblings):
                rows.append(
                    {
                        "payload": ctx.parent_payload
                        if node == ctx.parent
                        else ctx.sibling_payloads.get(node.candidate_id),
                        "verdict": node.verdict,
                        "metrics": node.metrics.model_dump(exclude={"cost_metrics"})
                        if node.metrics
                        else None,
                        "feedback": node.failure_summary,
                        "tiers": [
                            t.model_dump(mode="json")
                            for t in node.tier_outcomes
                            if t.tier != "tier2_sealed_holdout"
                        ],
                    }
                )
            return json.dumps(
                {"generation": ctx.parent.generation, "examples": rows, "feedback": ctx.feedback},
                sort_keys=True,
            )

        request = ModelRequest(
            operation_id=ctx.operation_id,
            model=self.provider.model_name,
            seed=ctx.rng_seed,
            max_tokens=self.max_tokens,
            messages=(
                ModelMessage(
                    role="system",
                    content="Improve the first draft using the development "
                    "feedback. Return JSON containing rationale and exactly one of patch "
                    "(UnifiedDiffPayload) or full_payload (normalized JSON object).",
                ),
                ModelMessage(role="user", content=evidence()),
            ),
        )
        if ceiling and isinstance(self.provider, (OfflineStubProvider, OpenAICompatibleProvider)):
            request = self.provider.cap_request(request, ceiling)
        return request

    async def propose_prepared(
        self, ctx: MutationContext, request: ModelRequest
    ) -> MutationProposal:
        if request.operation_id != ctx.operation_id:
            raise ValueError("Prepared request belongs to another mutation")
        response = await self.provider.generate(request)
        data = response.parsed_json
        if data is None or set(data) - {"rationale", "patch", "full_payload"}:
            raise ModelProviderError("Invalid structured mutation")
        try:
            return MutationProposal.model_validate_json(
                json.dumps(
                    {
                        **data,
                        "operator_id": self.operator_id,
                        "parent_candidate_id": ctx.parent.candidate_id,
                        "model_usage": response.usage.model_dump(),
                    }
                )
            )
        except ValueError:
            raise ModelProviderError("Invalid structured mutation") from None


class CrossoverMutator:
    operator_id = "crossover"

    async def propose(self, ctx: MutationContext) -> MutationProposal:
        pool = sorted(
            (
                n
                for n in ctx.siblings
                if n.candidate_id != ctx.parent.candidate_id
                and n.is_pareto_frontier
                and n.candidate_id in ctx.sibling_payloads
            ),
            key=lambda n: n.candidate_id,
        )
        if not ctx.parent.is_pareto_frontier or not pool:
            raise ValueError("Crossover requires two distinct frontier parents with payloads")
        rng = random.Random(ctx.rng_seed)
        other = rng.choice(pool)
        right = ctx.sibling_payloads[other.candidate_id]
        merged = dict(ctx.parent_payload)
        for key in sorted(right):
            if key not in merged or rng.choice((True, False)):
                merged[key] = right[key]
        return MutationProposal(
            operator_id=self.operator_id,
            parent_candidate_id=ctx.parent.candidate_id,
            additional_parent_ids=(other.candidate_id,),
            rationale="Recombine normalized parent fields",
            full_payload=merged,
        )
