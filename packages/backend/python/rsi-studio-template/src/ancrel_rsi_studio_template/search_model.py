"""A one-edit proposal policy shared by blind sampling and diagnostic-guided search."""

import json
from random import Random

from ancrel_rsi_evolution.model_provider import InferenceParams
from ancrel_rsi_evolution.models import BudgetUsage, CandidateNode, ModelRequest, MutationContext
from ancrel_rsi_evolution.mutators import ReflectiveDiffMutator
from ancrel_rsi_evolution.ports import ModelProvider
from ancrel_task_runtime.models import JsonObject

from .adapters.ontology import OBJECT, VARIABLE


class PromptMutator(ReflectiveDiffMutator):
    def __init__(
        self,
        provider: ModelProvider,
        *,
        params: InferenceParams | None = None,
        max_tokens: int = 512,
    ) -> None:
        super().__init__(
            provider,
            max_tokens=params.max_output_tokens
            if params and params.max_output_tokens
            else max_tokens,
        )
        self.params = params

    def prepare_request(
        self, ctx: MutationContext, ceiling: BudgetUsage | None = None
    ) -> ModelRequest:
        def development_only(node: CandidateNode) -> CandidateNode:
            # A generation-zero parent is the common blind starting point. Later drafts may
            # share development misses, but wall timing should never change the sampled edit.
            feedback = node.failure_summary
            for tier in node.tier_outcomes:
                if tier.tier == "tier1_dev_benchmark":
                    feedback = json.dumps(tier.bottleneck_profile.get("misses"), sort_keys=True)
            return node.model_copy(
                update={
                    "metrics": None,
                    "tier_outcomes": (),
                    "failure_summary": feedback if node.generation else None,
                }
            )

        parent = development_only(ctx.parent)
        request = super().prepare_request(
            ctx.model_copy(
                update={
                    "parent": parent,
                    "siblings": tuple(map(development_only, ctx.siblings)),
                    "feedback": parent.failure_summary or "",
                }
            ),
            ceiling,
        )
        if self.params and self.params.temperature is not None:
            return request.model_copy(update={"temperature": self.params.temperature})
        return request


def offline_edit(request: ModelRequest, rng: Random) -> JsonObject:
    example = json.loads(request.messages[-1].content)["examples"][0]
    bundle = OBJECT.validate_python(example["payload"])
    template = str(bundle["system.md"])
    variables = bundle["variables.yaml"]
    assert isinstance(variables, dict)
    misses = json.loads(example["feedback"]) if example["feedback"] else {}
    terms = set(VARIABLE.findall(template))
    edits = {
        "action": ("next_step" not in terms, ("plain", "mixed_language", "long_text")),
        "subject": ("topic" in terms, ("missing", "format_noise")),
        "state": ("status" in terms, ("missing", "contradictory")),
    }
    available = [name for name, (needed, _) in edits.items() if needed]
    if available:
        weights = [sum(misses.get(s, 0) for s in edits[name][1]) for name in available]
        edit = rng.choices(available, weights=weights if any(weights) else None)[0]
        if edit == "action":
            template = template.rstrip() + "\n{{next_step}}\n"
            variables.setdefault("next_step", "Action")
        elif edit == "subject":
            template = VARIABLE.sub(
                lambda m: "{{clean_topic}}" if m[1] == "topic" else m[0], template
            )
            variables["clean_topic"] = "Trim fences and whitespace, or use Untitled."
        else:
            template = VARIABLE.sub(
                lambda m: "{{resolved_status}}" if m[1] == "status" else m[0], template
            )
            variables["resolved_status"] = "Prefer the confirmed state, or use Unknown."
        bundle["system.md"] = template
    return {"rationale": "Apply one available summary edit.", "full_payload": bundle}
