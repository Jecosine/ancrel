from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError
from ancrel_rsi_kernel.models import CommandContext, VerbSpec
from ancrel_rsi_kernel.storage import InvalidRequestError
from ancrel_task_runtime.models import JsonObject

from .ontology import PromptOntologyAdapter, synthesize


class PromptDomainVerbs:
    namespace = "prompt"

    def describe_verbs(self) -> list[VerbSpec]:
        return [
            VerbSpec(
                name=f"prompt.{suffix}",
                capability=f"prompt.{suffix}",
                input_schema={
                    "type": "object",
                    "required": ["bundle"],
                    "properties": {"bundle": {"type": "object"}},
                },
                human_only=False,
                idempotency_scope="draft",
            )
            for suffix in ("inspect_rubric", "lint_variables", "synthesize_candidate")
        ]

    async def handle(self, verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject:
        if verb not in {item.name for item in self.describe_verbs()}:
            raise InvalidRequestError("Unknown prompt verb")
        if verb not in ctx.capabilities:
            raise CapabilityUnauthorizedError("This session lacks the requested capability")
        bundle = payload.get("bundle")
        if not isinstance(bundle, dict):
            raise InvalidRequestError("Expected a prompt bundle")
        errors = PromptOntologyAdapter().validate(bundle)
        if verb == "prompt.lint_variables":
            return {"violations": list(errors)}
        if errors:
            raise InvalidRequestError(", ".join(errors))
        if verb == "prompt.inspect_rubric":
            return {"rubric": bundle["rubric.yaml"]}
        return {"bundle": synthesize(bundle)}
