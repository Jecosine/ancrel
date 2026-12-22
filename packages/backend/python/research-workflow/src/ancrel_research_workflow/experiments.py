"""Optional [evolution]-extra facade wrapping experiment store, loop, and harness."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from pathlib import Path

from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.harness import FairBudgetBenchmarkHarness
from ancrel_rsi_evolution.host_helpers import HostExperimentHelper
from ancrel_rsi_evolution.loop import EvolutionLoop, SQLiteExperimentStore
from ancrel_rsi_evolution.models import (
    BlindTestComparison,
    BudgetUsage,
    CandidateNode,
    EvolutionCheckpoint,
    EvolutionConfig,
)
from ancrel_rsi_evolution.ports import (
    CandidateArchive,
    CandidateEvaluator,
    EvolutionCandidateCodec,
    HostExperimentHelperPort,
    MutationOperator,
    SealedHoldoutEvaluator,
)
from ancrel_task_runtime.errors import TaskNotFoundError
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    JsonObject,
    RunOutcome,
    TaskReceipt,
    TaskRecord,
)
from ancrel_task_runtime.ports import RunContextProtocol
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore

ConfigDecoder = Callable[[JsonObject], EvolutionConfig]
TaskConfigDecoder = Callable[[TaskRecord, JsonObject], EvolutionConfig]
AsyncLoopFactory = Callable[[EvolutionConfig, JsonObject], Awaitable[EvolutionLoop]]
InputGuard = Callable[[EvolutionConfig, JsonObject], None]
IncumbentFactory = Callable[[EvolutionConfig, JsonObject], CandidateNode]
EvaluatorFactory = Callable[[EvolutionConfig, JsonObject], CandidateEvaluator]
CodecFactory = Callable[[EvolutionConfig, JsonObject], EvolutionCandidateCodec]
ArchiveFactory = Callable[[EvolutionConfig, JsonObject], CandidateArchive]
MutatorFactory = Callable[[EvolutionConfig, JsonObject], MutationOperator]
BudgetEstimateFactory = Callable[[EvolutionConfig, JsonObject], BudgetUsage]
AfterRunCallback = Callable[[EvolutionConfig, EvolutionCheckpoint], None]


class ExperimentHost:
    """Shared checkpoint store, replay/queue, loop builder, executor, and harness wrapper."""

    task_type: str = EvolutionLoop.task_type

    def __init__(
        self,
        *,
        root: Path,
        tasks: SQLiteTaskStore,
        decode_config: ConfigDecoder | None = None,
        decode_task_config: TaskConfigDecoder | None = None,
        prepare_loop: AsyncLoopFactory | None = None,
        helper: HostExperimentHelperPort | None = None,
        input_guard: InputGuard | None = None,
        incumbent_factory: IncumbentFactory | None = None,
        evaluator_factory: EvaluatorFactory | None = None,
        codec_factory: CodecFactory | None = None,
        archive_factory: ArchiveFactory | None = None,
        mutator_factory: MutatorFactory | None = None,
        mutation_budget_factory: BudgetEstimateFactory | None = None,
        evaluation_budget_factory: BudgetEstimateFactory | None = None,
        after_run: AfterRunCallback | None = None,
    ) -> None:
        if decode_config is None and decode_task_config is None:
            raise ValueError("ExperimentHost requires decode_config or decode_task_config")
        self.root = root
        self.tasks = tasks
        self.checkpoints = SQLiteExperimentStore(root / "experiments.sqlite3")
        self.decode_config = decode_config
        self.decode_task_config = decode_task_config
        self.prepare_loop = prepare_loop
        self.helper: HostExperimentHelperPort = helper or HostExperimentHelper()
        self.input_guard = input_guard
        self.incumbent_factory = incumbent_factory
        self.evaluator_factory = evaluator_factory
        self.codec_factory = codec_factory
        self.archive_factory = archive_factory
        self.mutator_factory = mutator_factory
        self.mutation_budget_factory = mutation_budget_factory
        self.evaluation_budget_factory = evaluation_budget_factory
        self.after_run = after_run

    def _decode(self, head: TaskRecord, task_input: JsonObject) -> EvolutionConfig:
        if self.decode_task_config is not None:
            return self.decode_task_config(head, task_input)
        assert self.decode_config is not None
        return self.decode_config(task_input)

    def save(self, checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        self.checkpoints.save(checkpoint, fence_token=fence_token)

    def load_raw(self, experiment_id: str) -> EvolutionCheckpoint | None:
        """Raw resumable checkpoint read without queued/failed status overlay."""
        return self.checkpoints.load(experiment_id)

    def load(self, experiment_id: str) -> EvolutionCheckpoint | None:
        """Checkpoint read with failed/cancelled/queued status overlay for UI/CLI presentation."""
        checkpoint = self.checkpoints.load(experiment_id)
        if checkpoint is not None and checkpoint.experiment.status != "running":
            return checkpoint
        try:
            head: TaskRecord = self.tasks.get_task_head(experiment_id)
        except TaskNotFoundError:
            return checkpoint
        if head.task_type != self.task_type:
            return None
        if checkpoint is not None:
            if head.status in ("failed", "cancelled"):
                exp = checkpoint.experiment.model_copy(update={"status": head.status})
                return checkpoint.model_copy(update={"experiment": exp})
            return checkpoint
        task_input = self.tasks.get_task_input(experiment_id)
        config = self._decode(head, task_input)
        return self.helper.queued_checkpoint(config, head)

    def queue_or_replay(
        self,
        request: CreateTaskRequest,
        *,
        idempotency: IdempotencyContext | None = None,
    ) -> TaskReceipt:
        return self.tasks.create_task(request, idempotency=idempotency)

    def replay_receipt(self, idempotency: IdempotencyContext) -> TaskReceipt:
        record = self.tasks.get_receipt(idempotency)
        return self.helper.replay_receipt(record)

    async def wait_terminal(
        self,
        task_id: str,
        *,
        poll_seconds: float = 0.05,
        timeout_seconds: float | None = 60.0,
    ) -> TaskRecord:
        deadline = (
            asyncio.get_running_loop().time() + timeout_seconds
            if timeout_seconds is not None
            else None
        )
        while True:
            head = self.tasks.get_task_head(task_id)
            if head.status in ("succeeded", "failed", "cancelled"):
                return head
            if deadline is not None and asyncio.get_running_loop().time() >= deadline:
                raise TimeoutError(f"Task {task_id!r} did not reach terminal state in time")
            await asyncio.sleep(poll_seconds)

    def create_loop(
        self,
        config: EvolutionConfig,
        task_input: JsonObject,
        *,
        incumbent: CandidateNode | None = None,
        evaluator: CandidateEvaluator | None = None,
        codec: EvolutionCandidateCodec | None = None,
        archive: CandidateArchive | None = None,
        mutator: MutationOperator | None = None,
        mutation_budget: BudgetUsage | None = None,
        evaluation_budget: BudgetUsage | None = None,
        check_input: bool = True,
    ) -> EvolutionLoop:
        if check_input and self.input_guard is not None:
            self.input_guard(config, task_input)
        inc = incumbent or (
            self.incumbent_factory(config, task_input) if self.incumbent_factory else None
        )
        ev = evaluator or (
            self.evaluator_factory(config, task_input) if self.evaluator_factory else None
        )
        cd = codec or (self.codec_factory(config, task_input) if self.codec_factory else None)
        ar = archive or (
            self.archive_factory(config, task_input) if self.archive_factory else None
        )
        mt = mutator or (
            self.mutator_factory(config, task_input) if self.mutator_factory else None
        )
        mb = mutation_budget or (
            self.mutation_budget_factory(config, task_input)
            if self.mutation_budget_factory
            else usage(generations=1)
        )
        eb = evaluation_budget or (
            self.evaluation_budget_factory(config, task_input)
            if self.evaluation_budget_factory
            else usage(evaluations=1)
        )
        if inc is None or ev is None or cd is None or mt is None:
            raise ValueError(
                "ExperimentHost.create_loop requires incumbent, evaluator, codec, and mutator"
            )
        return EvolutionLoop(
            config=config,
            incumbent=inc,
            evaluator=ev,
            codec=cd,
            archive=ar,
            mutator=mt,
            store=self.checkpoints,
            mutation_budget=mb,
            evaluation_budget=eb,
        )

    async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
        task_input = self.tasks.get_task_input(ctx.lease.task_id)
        head = self.tasks.get_task_head(ctx.lease.task_id)
        config = self._decode(head, task_input)
        if self.prepare_loop is not None:
            if self.input_guard is not None:
                self.input_guard(config, task_input)
            loop = await self.prepare_loop(config, task_input)
        else:
            loop = self.create_loop(config, task_input)
        outcome = await loop.execute(ctx)
        if self.after_run is not None:
            cp = self.checkpoints.load(config.experiment_id)
            if cp is not None:
                self.after_run(config, cp)
        return outcome

    async def compare(
        self,
        *,
        loop: EvolutionLoop,
        judge: SealedHoldoutEvaluator,
        objective: str,
        comparison_id: str,
        dev_suite_id: str,
        holdout_window_id: str,
        minimum_gain: float = 0.0,
    ) -> BlindTestComparison:
        harness = FairBudgetBenchmarkHarness(
            loop,
            judge,
            objective=objective,
            minimum_gain=minimum_gain,
        )
        return await harness.run_blind_test(
            comparison_id=comparison_id,
            dev_suite_id=dev_suite_id,
            holdout_window_id=holdout_window_id,
        )
