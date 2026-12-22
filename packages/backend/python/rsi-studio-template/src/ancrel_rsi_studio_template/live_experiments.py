"""Compose durable prompt searches and the four-query sealed benchmark."""

import asyncio
import sys
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_research_workflow.experiments import ExperimentHost
from ancrel_rsi_evolution.archive import LineageParetoArchive
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.errors import InvariantVetoedError, ModelProviderError
from ancrel_rsi_evolution.holdout import SealedProcessHoldoutEvaluator
from ancrel_rsi_evolution.loop import EvolutionLoop
from ancrel_rsi_evolution.models import (
    BlindTestComparison,
    CandidateNode,
    EvolutionCheckpoint,
    EvolutionConfig,
    Experiment,
    HoldoutResult,
)
from ancrel_rsi_evolution.ports import ModelProvider
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_kernel.models import CommandContext
from ancrel_task_runtime.errors import TaskRuntimeError
from ancrel_task_runtime.models import CreateTaskRequest, JsonObject, RunOutcome, TaskRecord
from ancrel_task_runtime.ports import RunContextProtocol
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore

from .adapters.evolution import PromptCandidateCodec, PromptDevEvaluator
from .adapters.ontology import canonical, digest
from .durable_tasks import EvaluationTasks
from .experiments import CompareOptions, RunOptions, SearchOptions
from .preview_kernel import SCOPE
from .provider_registry import Registry
from .search_model import PromptMutator, offline_edit

WINDOW = "synthetic-studio-window-v1"


class PairedJudge(SealedProcessHoldoutEvaluator):
    """Include the frozen best-of-N reference in every arm's one sealed query."""

    best_of_n: Callable[[], CandidateNode]

    async def evaluate_holdout(
        self,
        candidate_digest: str,
        artifact_uri: str,
        incumbent_digest: str,
        holdout_window_id: str,
        *,
        reference_digests: tuple[str, ...] = (),
    ) -> HoldoutResult:
        return await super().evaluate_holdout(
            candidate_digest,
            artifact_uri,
            incumbent_digest,
            holdout_window_id,
            reference_digests=(*reference_digests, self.best_of_n().artifact_sha256),
        )


class LiveExperiments:
    task_type = EvolutionLoop.task_type

    def __init__(
        self,
        root: Path,
        tasks: SQLiteTaskStore,
        load_revision: Callable[[str], JsonObject],
        provider: ModelProvider | None = None,
        sealed_dir: Path | None = None,
        worker_prefix: tuple[str, ...] = (),
    ) -> None:
        self.root, self.tasks, self.load_revision = root, tasks, load_revision
        self.codec = PromptCandidateCodec(root / "candidates")
        self.dev = PromptDevEvaluator(self.codec)
        self.experiment_host = ExperimentHost(
            root=root,
            tasks=tasks,
            decode_task_config=self._decode_task_config,
            input_guard=self._guard_input,
            prepare_loop=self._prepare_loop,
        )
        self.checkpoints = self.experiment_host.checkpoints
        self.provider, self.sealed_dir, self.worker_prefix = provider, sealed_dir, worker_prefix
        self.model = provider.model_name if provider else "prompt-summary-offline-v1"
        self.inputs: JsonObject = {
            "model": self.model,
            "dev_suite_id": self.dev.suite_id,
            "provider": provider.provider_id if provider else "offline",
        }
        self.registry = Registry()
        self.comparison_lock = asyncio.Lock()

    def _decode_task_config(self, head: TaskRecord, task_input: JsonObject) -> EvolutionConfig:
        options = RunOptions.model_validate(task_input["options"])
        return EvolutionConfig(
            experiment_id=head.task_id,
            task_id=head.task_id,
            scope_id=head.scope_id,
            base_revision=options.base_revision,
            incumbent_id="incumbent",
            seed=options.seed,
            budget_limits=options.limits(),
            max_holdout_queries_per_experiment=4,
        )

    def _guard_input(self, config: EvolutionConfig, task_input: JsonObject) -> None:
        if task_input["inputs"] != self.inputs:
            raise InvariantVetoedError("Experiment provider or development suite changed")
        options = RunOptions.model_validate(task_input["options"])
        if self.binding_version(options) != task_input.get("binding_version"):
            raise InvariantVetoedError("Provider settings changed")

    async def _prepare_loop(
        self, config: EvolutionConfig, task_input: JsonObject
    ) -> EvolutionLoop:
        options = RunOptions.model_validate(task_input["options"])
        return await self.loop(
            config.experiment_id, options, self.load_revision(options.base_revision)
        )

    @property
    def store(self) -> "LiveExperiments":
        return self

    def save(self, checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        self.experiment_host.save(checkpoint, fence_token=fence_token)

    def load(self, experiment_id: str) -> EvolutionCheckpoint | None:
        return self.experiment_host.load(experiment_id)

    async def run(self, ctx: CommandContext, options: RunOptions) -> Experiment:
        body = options.model_dump(mode="json", by_alias=True, exclude_none=True)
        version = self.binding_version(options)
        receipt = self.experiment_host.queue_or_replay(
            CreateTaskRequest(
                scope_id=ctx.scope_id,
                task_type=self.task_type,
                payload={"options": body, "inputs": self.inputs, "binding_version": version},
                created_by=ctx.actor,
                trace_id=ctx.trace_id,
            ),
            idempotency=EvaluationTasks.idempotency(ctx, {}, "experiment.run"),
        )
        return await self.result(receipt.task_id, options.wait)

    async def replay(self, ctx: CommandContext) -> Experiment:
        # CommandHandler has already checked the request fingerprint and scope.
        receipt = self.experiment_host.replay_receipt(
            EvaluationTasks.idempotency(ctx, {}, "experiment.run")
        )
        return await self.result(
            receipt.task_id,
            RunOptions.model_validate(self.tasks.get_task_input(receipt.task_id)["options"]).wait,
        )

    async def result(self, task_id: str, wait: bool) -> Experiment:
        if wait:
            head = await self.experiment_host.wait_terminal(
                task_id, poll_seconds=0.025, timeout_seconds=None
            )
            if head.status == "failed":
                raise TaskRuntimeError("Experiment worker failed", details={"task_id": task_id})
        result = self.load(task_id)
        assert result
        return result.experiment

    async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
        return await self.experiment_host.execute(ctx)

    def binding_version(self, options: SearchOptions) -> str | None:
        if options.bindings is None:
            return None
        if self.provider is not None:
            raise ValueError("Host fixes the experiment provider")
        return self.registry.selection(options.bindings).version

    async def loop(
        self, experiment_id: str, options: SearchOptions, bundle: JsonObject
    ) -> EvolutionLoop:
        selected = (
            self.registry.provider(options.bindings, options.seed, self.root)
            if options.bindings
            else None
        )
        checkpoint = self.experiment_host.load_raw(experiment_id)
        if checkpoint:
            incumbent = next(
                n for n in checkpoint.nodes if n.candidate_id == checkpoint.experiment.incumbent_id
            )
            if self.codec.payload(incumbent) != bundle:
                raise InvariantVetoedError("Checkpoint incumbent differs from the pinned revision")
        else:
            incumbent = self.codec.freeze("incumbent", bundle)
            evaluated = await self.dev.evaluate(incumbent, operation_id="incumbent-dev")
            incumbent = incumbent.model_copy(
                update={
                    "status": "evaluated",
                    "verdict": evaluated.verdict,
                    "metrics": evaluated.metrics,
                }
            )
        provider = (
            selected
            or self.provider
            or OfflineStubProvider(options.seed, model_name=self.model, script=offline_edit)
        )
        config = EvolutionConfig(
            experiment_id=experiment_id,
            task_id=experiment_id,
            scope_id=SCOPE,
            base_revision=options.base_revision,
            incumbent_id=incumbent.candidate_id,
            seed=options.seed,
            budget_limits=options.limits(),
            max_holdout_queries_per_experiment=4,
        )
        return self.experiment_host.create_loop(
            config,
            bundle,
            incumbent=incumbent,
            evaluator=self.dev,
            codec=self.codec,
            archive=LineageParetoArchive(experiment_id),
            mutator=PromptMutator(
                provider,
                params=options.bindings.roles["strategy"].params if options.bindings else None,
            ),
            mutation_budget=usage(tokens=2048, cost=0.02, wall=30, generations=1),
            evaluation_budget=usage(wall=2, evaluations=1),
            check_input=False,
        )

    async def compare(self, ctx: CommandContext, options: CompareOptions) -> BlindTestComparison:
        bundle = self.load_revision(options.base_revision)
        sha = self.codec.ontology.compute_digest(bundle)
        # A benchmark binds immutable content, so independent workspaces produce the same identity.
        inputs = self.inputs
        if options.bindings:
            self.binding_version(options)
            inputs = {**inputs, "bindings": options.bindings.round_trip()}
        study = digest(
            canonical([sha, inputs, WINDOW, options.seed, options.limits().model_dump()])
        )
        loop = await self.loop(
            "prompt-study", options.model_copy(update={"base_revision": sha}), bundle
        )

        def best() -> CandidateNode:
            checkpoint = self.experiment_host.load_raw(f"prompt-study/{study}/best_of_n")
            assert checkpoint
            return next(
                n
                for n in checkpoint.nodes
                if n.candidate_id == checkpoint.experiment.best_candidate_id
            )

        async with self.comparison_lock:
            with TemporaryDirectory() as temp:
                window = self.sealed_dir
                if window is None:
                    window = Path(temp) / "window"
                    child = await asyncio.create_subprocess_exec(
                        sys.executable,
                        "-I",
                        "-m",
                        "ancrel_rsi_studio_template.sealed_score",
                        str(window),
                        stdout=asyncio.subprocess.DEVNULL,
                        stderr=asyncio.subprocess.DEVNULL,
                    )
                    if await child.wait():
                        raise ModelProviderError(
                            "Set PROMPT_STUDIO_SEALED_DIR to a provisioned read-only window"
                        )
                judge = PairedJudge(
                    window,
                    max_queries=4,
                    quota_path=self.root / "quota.sqlite3",
                    experiment_id=study,
                    objective="accuracy",
                    seed=options.seed,
                    scorer_path=Path(__file__).with_name("sealed_score.py"),
                    worker_prefix=(
                        *self.worker_prefix,
                        "env",
                        f"PROMPT_STUDIO_ARTIFACTS={self.codec.root}",
                    ),
                )
                judge.best_of_n = best
                return await self.experiment_host.compare(
                    loop=loop,
                    judge=judge,
                    objective="accuracy",
                    comparison_id=study,
                    dev_suite_id=self.dev.suite_id,
                    holdout_window_id=WINDOW,
                )
