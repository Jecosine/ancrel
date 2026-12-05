"""Presentation of queued tasks, idempotency receipts, and frozen comparison checkpoints."""

from collections.abc import Mapping
from typing import get_args

from ancrel_rsi_kernel.errors import DeliveryUnknownError
from ancrel_task_runtime.models import IdempotencyRecord, Sha256, TaskReceipt, TaskRecord
from pydantic import ValidationError

from .budget import usage
from .models import (
    ArmId,
    BudgetSnapshot,
    EvolutionCheckpoint,
    EvolutionConfig,
    Experiment,
    ExperimentRunSummary,
)


class HostExperimentHelper:
    @staticmethod
    def queued_checkpoint(config: EvolutionConfig, task: TaskRecord) -> EvolutionCheckpoint:
        if (task.scope_id, task.task_id) != (config.scope_id, config.task_id):
            raise ValueError("Task does not own this experiment")
        experiment = Experiment(
            experiment_id=config.experiment_id,
            task_id=config.task_id,
            scope_id=config.scope_id,
            base_revision=config.base_revision,
            incumbent_id=config.incumbent_id,
            seed=config.seed,
            status=task.status if task.status in ("failed", "cancelled") else "queued",
            budget_limits=config.budget_limits,
            budget_usage=usage(),
            archive_snapshot=None,
            best_candidate_id=None,
            checkpoint_ref=None,
            created_at=task.created_at,
            updated_at=task.updated_at,
        )
        return EvolutionCheckpoint(
            experiment=experiment,
            nodes=(),
            next_operation_id=None,
            budget=BudgetSnapshot(
                experiment_id=config.experiment_id, limits=config.budget_limits, operations=()
            ),
        )

    @staticmethod
    def replay_receipt(record: IdempotencyRecord | None) -> TaskReceipt:
        if record is None or not 200 <= record.http_status < 300:
            raise DeliveryUnknownError("Experiment has no committed task receipt")
        try:
            receipt = TaskReceipt.model_validate(record.response_body)
        except ValidationError as error:
            raise DeliveryUnknownError("Experiment receipt is invalid") from error
        if receipt.scope_id != record.scope_id:
            raise DeliveryUnknownError("Experiment receipt belongs to another scope")
        return receipt

    @staticmethod
    def summarize_arm(arm_id: ArmId, checkpoint: EvolutionCheckpoint) -> ExperimentRunSummary:
        experiment = checkpoint.experiment
        if experiment.status not in ("budget_exhausted", "succeeded"):
            raise ValueError("Comparison arm has no frozen development winner")
        winner = next(
            (n for n in checkpoint.nodes if n.candidate_id == experiment.best_candidate_id), None
        )
        if (
            winner is None
            or winner.status != "evaluated"
            or winner.verdict != "passed"
            or winner.metrics is None
            or not winner.metrics.hard_invariants_passed
            or experiment.archive_snapshot is None
            or winner.candidate_id not in experiment.archive_snapshot.frontier_ids
        ):
            raise ValueError("Missing or infeasible frozen development winner")
        return ExperimentRunSummary(
            arm_id=arm_id,
            experiment_id=experiment.experiment_id,
            winner_candidate_id=winner.candidate_id,
            winner_digest=winner.artifact_sha256,
            consumed_budget=experiment.budget_usage,
        )

    @classmethod
    def frozen_winner_digests(
        cls, checkpoints: Mapping[ArmId, EvolutionCheckpoint]
    ) -> dict[ArmId, Sha256]:
        """Resolve the four references once, before any sealed query is submitted."""
        if set(checkpoints) != set(get_args(ArmId)):
            raise ValueError("All four arm checkpoints are required")
        return {
            arm: cls.summarize_arm(arm, checkpoints[arm]).winner_digest for arm in get_args(ArmId)
        }
