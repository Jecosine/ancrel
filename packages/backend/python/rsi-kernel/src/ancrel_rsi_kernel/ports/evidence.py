from typing import Protocol

from ..models import EvaluationRun, EvaluationSuite, FrozenEvalContext
from .sandbox import SandboxRunner


class EvidenceAdapter(Protocol):
    def select_suites(self, scope_id: str, target_ref: str) -> list[EvaluationSuite]: ...
    def freeze_inputs(
        self, suites: list[EvaluationSuite], candidate_digest: str
    ) -> FrozenEvalContext: ...


class Evaluator(Protocol):
    async def evaluate(self, ctx: FrozenEvalContext, sandbox: SandboxRunner) -> EvaluationRun: ...
