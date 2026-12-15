"""The host supplies search execution and its fenced checkpoint store at composition time."""

from collections.abc import Callable
from typing import Literal, Protocol, get_args

from ancrel_rsi_evolution.errors import ModelProviderError
from ancrel_rsi_evolution.model_provider import RoleBindings
from ancrel_rsi_evolution.models import ArmId, BlindTestComparison, BudgetLimits, Experiment
from ancrel_rsi_evolution.ports import ExperimentStore
from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError, RevisionConflictError
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_kernel.storage import RecordNotFoundError
from ancrel_task_runtime.models import Identifier, JsonObject
from pydantic import Field, field_validator

from .preview_kernel import required

EXPERIMENTS = ("experiment.run", "experiment.status", "experiment.archive", "experiment.compare")


class SearchOptions(BudgetLimits):
    bindings: RoleBindings | None = None
    max_llm_tokens: int = Field(default=16384, ge=0)
    max_cost_usd: float = Field(default=2.0, ge=0, allow_inf_nan=False)
    max_sandbox_cpu_seconds: float = Field(default=60, ge=0, allow_inf_nan=False)
    max_wall_clock_seconds: float = Field(default=600, ge=0, allow_inf_nan=False)
    max_generations: int = Field(default=6, ge=0)
    max_evaluations: int = Field(default=24, ge=0)
    seed: int = 42
    base_revision: Identifier

    def limits(self) -> BudgetLimits:
        return BudgetLimits.model_validate(self.model_dump(include=set(BudgetLimits.model_fields)))


class RunOptions(SearchOptions):
    strategy: Literal["reflective"] = "reflective"
    wait: bool = True


class CompareOptions(SearchOptions):
    arms: list[ArmId] = Field(default_factory=lambda: list(get_args(ArmId)))

    @field_validator("arms")
    @classmethod
    def four_arms(cls, arms: list[ArmId]) -> list[ArmId]:
        if sorted(arms) != sorted(get_args(ArmId)):
            raise ValueError("Compare requires each of the four arms once")
        return arms


class ExperimentService(Protocol):
    @property
    def store(self) -> ExperimentStore: ...
    async def run(self, ctx: CommandContext, options: RunOptions) -> Experiment: ...
    async def compare(
        self, ctx: CommandContext, options: CompareOptions
    ) -> BlindTestComparison: ...


async def experiment_command(
    service: ExperimentService | None,
    command: str,
    ctx: CommandContext,
    body: JsonObject,
    accepted_revision: Callable[[], str],
) -> JsonObject:
    if ctx.task_id or ctx.draft_id:
        raise CapabilityUnauthorizedError("Search requires a workspace-scoped capability")
    if service is None:
        raise ModelProviderError("Configure an experiment service on the Prompt Studio host")
    if command in ("experiment.run", "experiment.compare"):
        base = accepted_revision()
        if ctx.base_revision not in (None, base) or body.get("base_revision", base) != base:
            raise RevisionConflictError("Accepted revision changed")
        options = {**body, "base_revision": base}
        result: Experiment | BlindTestComparison
        if command == "experiment.run":
            result = await service.run(ctx, RunOptions.model_validate(options))
        else:
            result = await service.compare(ctx, CompareOptions.model_validate(options))
        return result.model_dump(mode="json")
    checkpoint = service.store.load(required(body, "experiment_id"))
    if checkpoint is None or checkpoint.experiment.scope_id != ctx.scope_id:
        raise RecordNotFoundError("Experiment does not exist in this workspace")
    if command == "experiment.status":
        return checkpoint.experiment.model_dump(mode="json")
    snapshot = checkpoint.experiment.archive_snapshot
    return {
        "archive_snapshot": snapshot.model_dump(mode="json") if snapshot else None,
        "nodes": [node.model_dump(mode="json") for node in checkpoint.nodes],
    }
