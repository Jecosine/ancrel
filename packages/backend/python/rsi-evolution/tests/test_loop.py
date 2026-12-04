from pathlib import Path
from types import ModuleType
from unittest.mock import AsyncMock

import pytest
from ancrel_rsi_evolution import EvolutionCheckpoint
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.loop import SQLiteExperimentStore
from ancrel_task_runtime.errors import StaleFenceError
from ancrel_task_runtime.models import CreateTaskRequest
from ancrel_task_runtime.runner import TaskRunner
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore

pytest_plugins = ("evolution_fixtures",)


@pytest.mark.asyncio
@pytest.mark.parametrize("crash_at", ["generation", "evaluation"])
async def test_checkpoint_restart(tmp_path: Path, demo: ModuleType, crash_at: str) -> None:
    loop = await demo.build_loop(tmp_path)
    loop.clock = lambda: 0
    model = loop.mutator.provider
    first = AsyncMock(wraps=model.generate)
    model.generate = first
    original = loop.store.save

    def save(checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        original(checkpoint, fence_token=fence_token)
        if crash_at == "generation" and checkpoint.experiment.archive_snapshot.total_evaluated == 3:
            raise RuntimeError("crash")
        if crash_at == "evaluation" and (checkpoint.next_operation_id or "").endswith(
            "/2/evaluate"
        ):
            raise RuntimeError("crash")

    loop.store.save = save
    with pytest.raises(RuntimeError, match="crash"):
        await loop.run()
    assert first.await_count == 2
    resumed = await demo.build_loop(tmp_path)
    resumed.clock = lambda: 0
    second = AsyncMock(wraps=resumed.mutator.provider.generate)
    resumed.mutator.provider.generate = second
    result = await resumed.run(fence_token=2)
    assert result.status == "budget_exhausted" and result.best_candidate_id
    assert result.archive_snapshot.total_evaluated == 4
    assert second.await_count == 1
    assert result.budget_usage.fits(result.budget_limits)
    assert result.budget_usage.consumed_evaluations == result.budget_usage.consumed_generations == 3
    saved = resumed.store.load("keywords")
    assert len({op.operation_id for op in saved.budget.operations if op.actual}) == 6
    assert await resumed.run(fence_token=2) == result
    assert second.await_count == 1
    with pytest.raises(StaleFenceError):
        SQLiteExperimentStore(tmp_path / "search.sqlite").save(saved, fence_token=1)
    reference = tmp_path / "reference"
    reference.mkdir()
    uninterrupted = await demo.build_loop(reference)
    uninterrupted.clock = lambda: 0
    assert result.budget_usage == (await uninterrupted.run()).budget_usage


@pytest.mark.asyncio
async def test_tight_budget_and_runtime_events(tmp_path: Path, demo: ModuleType) -> None:
    loop = await demo.build_loop(tmp_path)
    runtime = SQLiteTaskStore(tmp_path / "tasks.sqlite")
    runtime.migrate()
    receipt = runtime.create_task(
        CreateTaskRequest(
            scope_id="triage",
            task_type=loop.task_type,
            payload={},
            created_by="host",
            trace_id="trace",
        )
    )
    limits = loop.config.budget_limits.model_copy(update={"max_evaluations": 1})
    loop.config = loop.config.model_copy(
        update={"budget_limits": limits, "task_id": receipt.task_id}
    )
    assert await TaskRunner(runtime, [loop]).run_once()
    saved = loop.store.load("keywords")
    assert saved.experiment.status == "budget_exhausted" and saved.experiment.best_candidate_id
    assert len(saved.nodes) == 2 and saved.experiment.budget_usage.consumed_evaluations == 1
    events = runtime.list_events(receipt.task_id)
    assert any(e.type == "progress" and e.payload.get("next_operation_id") for e in events)
    assert runtime.get_task_head(receipt.task_id).status == "succeeded"


@pytest.mark.asyncio
async def test_runtime_cancellation_preserves_archive(tmp_path: Path, demo: ModuleType) -> None:
    loop = await demo.build_loop(tmp_path)
    runtime = SQLiteTaskStore(tmp_path / "tasks")
    runtime.migrate()
    task = runtime.create_task(
        CreateTaskRequest(
            scope_id="triage",
            task_type=loop.task_type,
            payload={},
            created_by="host",
            trace_id="trace",
        )
    )
    loop.config = loop.config.model_copy(update={"task_id": task.task_id})
    save = loop.store.save

    def cancel_after_generation(checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        save(checkpoint, fence_token=fence_token)
        if (
            checkpoint.experiment.status == "running"
            and checkpoint.experiment.archive_snapshot.total_evaluated == 2
        ):
            runtime.cancel_task(task.task_id)

    loop.store.save = cancel_after_generation
    assert await TaskRunner(runtime, [loop]).run_once()
    assert runtime.get_task_head(task.task_id).status == "cancelled"
    exp = loop.store.load("keywords").experiment
    assert exp.status == "cancelled" and exp.budget_usage.consumed_evaluations == 1
    assert exp.best_candidate_id in exp.archive_snapshot.frontier_ids


@pytest.mark.asyncio
async def test_unaffordable_prompt_never_bills_or_evaluates(
    tmp_path: Path, demo: ModuleType
) -> None:
    loop = await demo.build_loop(tmp_path)
    loop.mutation_budget = usage(tokens=1, cost=0.001, wall=1, generations=1)
    model = loop.mutator.provider
    model.generate = AsyncMock(wraps=model.generate)
    result = await loop.run()
    assert result.status == "budget_exhausted" and result.budget_usage == usage()
    assert result.best_candidate_id == loop.incumbent.candidate_id
    model.generate.assert_not_called()
