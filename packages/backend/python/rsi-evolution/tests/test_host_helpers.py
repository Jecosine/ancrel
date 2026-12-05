from datetime import UTC, datetime
from pathlib import Path
from types import ModuleType

import pytest
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.harness import ARMS, FairBudgetBenchmarkHarness
from ancrel_rsi_evolution.holdout import SealedFileHoldoutEvaluator
from ancrel_rsi_evolution.host_helpers import HostExperimentHelper
from ancrel_rsi_evolution.models import BudgetLimits, EvolutionConfig
from ancrel_rsi_evolution.ports import HostExperimentHelperPort
from ancrel_rsi_kernel.errors import DeliveryUnknownError
from ancrel_task_runtime.models import IdempotencyRecord, TaskReceipt, TaskRecord

pytest_plugins = ("evolution_fixtures",)


def test_render_queued_and_replay_committed_receipt(limits: BudgetLimits) -> None:
    helper: HostExperimentHelperPort = HostExperimentHelper()
    now = datetime.now(UTC)
    config = EvolutionConfig(
        experiment_id="exp",
        scope_id="scope",
        task_id="task",
        base_revision="r1",
        incumbent_id="original",
        seed=3,
        budget_limits=limits,
        max_holdout_queries_per_experiment=4,
    )
    task = TaskRecord(
        scope_id="scope",
        task_id="task",
        status="queued",
        task_type="rsi.evolution",
        active_run_id=None,
        last_event_seq=1,
        input_digest="a" * 64,
        trace_id="trace",
        created_by="host",
        created_at=now,
        updated_at=now,
    )
    queued = helper.queued_checkpoint(config, task)
    assert queued.experiment.status == "queued" and queued.experiment.created_at == now
    assert queued.experiment.budget_usage == usage() and queued.budget.limits == limits
    assert queued.nodes == queued.budget.operations == () and queued.next_operation_id is None
    assert (
        helper.queued_checkpoint(
            config, task.model_copy(update={"status": "cancelled"})
        ).experiment.status
        == "cancelled"
    )
    with pytest.raises(ValueError):
        helper.queued_checkpoint(config, task.model_copy(update={"scope_id": "other"}))
    receipt = TaskReceipt(
        scope_id="scope",
        task_id="task",
        run_id=None,
        state="queued",
        idempotency_key="key",
        result_digest=None,
    )
    record = IdempotencyRecord(
        scope_id="scope",
        endpoint="tasks",
        idempotency_key="key",
        request_digest="b" * 64,
        http_status=202,
        response_body=receipt.model_dump(mode="json"),
        created_at=now,
    )
    assert helper.replay_receipt(record) == receipt
    for unknown in (
        None,
        record.model_copy(update={"response_body": {}}),
        record.model_copy(update={"http_status": 500}),
    ):
        with pytest.raises(DeliveryUnknownError):
            helper.replay_receipt(unknown)
    with pytest.raises(ValueError):
        helper.summarize_arm("incumbent", queued)


@pytest.mark.asyncio
async def test_resolve_completed_four_arm_references(demo: ModuleType, tmp_path: Path) -> None:
    loop = await demo.build_loop(tmp_path)
    sealed = SealedFileHoldoutEvaluator(
        demo.prepare_sealed(tmp_path),
        quota_path=tmp_path / "q",
        max_queries=4,
        experiment_id="study",
        objective="accuracy",
    )
    comparison = await FairBudgetBenchmarkHarness(
        loop, sealed, objective="accuracy"
    ).run_blind_test(comparison_id="study", dev_suite_id="dev", holdout_window_id="messages-v1")
    checkpoints = {a: loop.store.load(f"keywords/study/{a}") for a in ARMS}
    digests = HostExperimentHelper.frozen_winner_digests(checkpoints)
    for arm in comparison.arms:
        summary = HostExperimentHelper.summarize_arm(arm.arm_id, checkpoints[arm.arm_id])
        assert digests[arm.arm_id] == arm.sealed_holdout.candidate_digest == summary.winner_digest
        assert (
            arm.winner_candidate_id == summary.winner_candidate_id
            and arm.consumed_budget == summary.consumed_budget
        )
        assert digests["best_of_n"] in {c.reference_digest for c in arm.sealed_holdout.comparisons}
    del checkpoints["incumbent"]
    with pytest.raises(ValueError, match="four"):
        HostExperimentHelper.frozen_winner_digests(checkpoints)
