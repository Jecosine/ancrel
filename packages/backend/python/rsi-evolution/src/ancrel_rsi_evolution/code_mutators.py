"""Replayable, scope-checked source edits and zero-provider coordinate search."""

import json
import random
from collections.abc import Mapping

from ancrel_task_runtime.models import JsonObject
from pydantic import TypeAdapter

from .code_ontology import ScopedCodeOntologyAdapter
from .errors import ImmutablePathViolationError, ModelProviderError
from .models import (
    BudgetUsage,
    CandidateNode,
    CodeMutatorContext,
    ModelMessage,
    ModelRequest,
    MutationContext,
    MutationProposal,
    ProfileHotspot,
)
from .mutators import ReflectiveDiffMutator
from .ports import ModelProvider
from .providers import OfflineStubProvider, OpenAICompatibleProvider

_OBJECT = TypeAdapter(JsonObject)


class ProfileGuidedCodeMutator(ReflectiveDiffMutator):
    operator_id = "profile_guided_code"

    def __init__(
        self,
        provider: ModelProvider,
        *,
        ontology: ScopedCodeOntologyAdapter,
        max_tokens: int = 4096,
    ) -> None:
        super().__init__(provider, max_tokens=max_tokens)
        self.ontology = ontology

    def _mutable(self, payload: JsonObject) -> JsonObject:
        return {p: v for p, v in payload.items() if self.ontology.is_mutable(p)}

    @staticmethod
    def enrich(ctx: MutationContext) -> CodeMutatorContext:
        enriched = CodeMutatorContext.model_validate(ctx.model_dump())
        traces = list(enriched.counterexamples)
        hotspots = list(enriched.hotspots)
        for tier in ctx.parent.tier_outcomes:
            if tier.tier == "tier2_sealed_holdout":
                continue
            traces.extend(t for t in tier.counterexamples if t not in traces)
            raw = tier.bottleneck_profile.get("hotspots", [])
            if not isinstance(raw, list):
                raise ValueError("Expected a list of development hotspots")
            for item in raw:
                spot = ProfileHotspot.model_validate(item)
                if spot not in hotspots:
                    hotspots.append(spot)
        return enriched.model_copy(
            update={"counterexamples": tuple(traces), "hotspots": tuple(hotspots)}
        )

    def prepare_request(
        self, ctx: MutationContext, ceiling: BudgetUsage | None = None
    ) -> ModelRequest:
        enriched = self.enrich(ctx)

        def example(node: CandidateNode, payload: JsonObject) -> JsonObject:
            return {
                "payload": self._mutable(payload),
                "verdict": node.verdict,
                "feedback": node.failure_summary,
                "metrics": node.metrics.model_dump(mode="json", exclude={"cost_metrics"})
                if node.metrics
                else None,
                "tiers": [
                    t.model_dump(mode="json", exclude={"duration_ms"})
                    for t in node.tier_outcomes
                    if t.tier != "tier2_sealed_holdout"
                ],
            }

        evidence = {
            "examples": [
                example(ctx.parent, ctx.parent_payload),
                *(example(n, ctx.sibling_payloads.get(n.candidate_id, {})) for n in ctx.siblings),
            ],
            "feedback": ctx.feedback,
            "counterexamples": [t.model_dump(mode="json") for t in enriched.counterexamples],
            "hotspots": [s.model_dump(mode="json") for s in enriched.hotspots],
            "mutable_globs": self.ontology.policy.mutable_globs,
            "immutable_globs": self.ontology.policy.immutable_globs,
        }
        request = ModelRequest(
            operation_id=ctx.operation_id,
            model=self.provider.model_name,
            max_tokens=self.max_tokens,
            seed=ctx.rng_seed,
            messages=(
                ModelMessage(
                    role="system",
                    content="Improve the first source bundle using the development "
                    "evidence. Return JSON containing rationale and full_payload. Supply the "
                    "complete mutable file map, including unchanged mutable files.",
                ),
                ModelMessage(role="user", content=json.dumps(evidence, sort_keys=True)),
            ),
        )
        if ceiling and isinstance(self.provider, (OfflineStubProvider, OpenAICompatibleProvider)):
            request = self.provider.cap_request(request, ceiling)
        return request

    async def propose_prepared(
        self, ctx: MutationContext, request: ModelRequest
    ) -> MutationProposal:
        proposal = await super().propose_prepared(ctx, request)
        if proposal.full_payload is None:
            raise ModelProviderError("Expected a complete mutable source bundle")
        candidate = {p: v for p, v in ctx.parent_payload.items() if not self.ontology.is_mutable(p)}
        for path in proposal.full_payload:
            if not self.ontology.is_mutable(path):
                raise ImmutablePathViolationError(
                    "Model proposed a read-only path", details={"path": path}
                )
        candidate.update(proposal.full_payload)
        self.ontology.compute_diff(ctx.parent_payload, candidate)
        return proposal.model_copy(update={"full_payload": candidate})


class ParameterTuningMutator:
    """Change one coordinate in a mutable JSON parameter file, preserving every other file."""

    operator_id = "parameter_tuning"

    def __init__(
        self,
        *,
        parameter_path: str = "parameters.json",
        parameter_specs: Mapping[str, tuple[int | float, ...]] | None = None,
    ) -> None:
        self.parameter_path = parameter_path
        self.parameter_specs = dict(parameter_specs or {})

    async def propose(self, ctx: MutationContext) -> MutationProposal:
        enriched = CodeMutatorContext.model_validate(
            {
                **ctx.model_dump(),
                "parameter_specs": {
                    **self.parameter_specs,
                    **(ctx.parameter_specs if isinstance(ctx, CodeMutatorContext) else {}),
                },
            }
        )
        source = ctx.parent_payload.get(self.parameter_path)
        if not isinstance(source, str):
            raise ValueError(f"Expected JSON source in {self.parameter_path}")
        params = _OBJECT.validate_json(source, strict=True)
        alternatives: list[tuple[str, int | float]] = []
        for key, grid in sorted(enriched.parameter_specs.items()):
            if type(params.get(key)) not in (int, float):
                raise ValueError(f"Expected a numeric parameter {key}")
            alternatives.extend((key, value) for value in grid if value != params[key])
        if not alternatives:
            raise ValueError("Parameter grid has no alternative coordinate")
        name, value = random.Random(ctx.rng_seed).choice(alternatives)
        params[name] = value
        return MutationProposal(
            parent_candidate_id=ctx.parent.candidate_id,
            operator_id=self.operator_id,
            rationale=f"Set {name} to {value}",
            full_payload={
                **ctx.parent_payload,
                self.parameter_path: json.dumps(params, sort_keys=True, indent=2, allow_nan=False)
                + "\n",
            },
        )
