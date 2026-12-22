"""Task-runner leases and evolution checkpoints share a frozen solver artifact."""

import json
import random
from collections.abc import Callable
from pathlib import Path
from typing import Literal

from ancrel_research_workflow.experiments import ExperimentHost
from ancrel_rsi_evolution.archive import LineageParetoArchive
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.code_mutators import ParameterTuningMutator, ProfileGuidedCodeMutator
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_evolution.holdout import SealedProcessHoldoutEvaluator
from ancrel_rsi_evolution.loop import EvolutionLoop, evaluated_candidate
from ancrel_rsi_evolution.models import (
    BehaviorAxisSpec,
    BudgetLimits,
    CandidateEvaluation,
    CandidateNode,
    EvolutionCheckpoint,
    EvolutionConfig,
    MapElitesConfig,
    ModelRequest,
    Quantity,
)
from ancrel_rsi_evolution.mutators import ReflectiveDiffMutator
from ancrel_rsi_evolution.ports import (
    CandidateEvaluator,
    HostExperimentHelperPort,
    MapElitesArchivePort,
    ModelProvider,
    MutationOperator,
    SealedHoldoutEvaluator,
)
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_kernel.errors import SandboxCapabilityUnavailableError
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_kernel.storage import RecordNotFoundError, canonical, digest
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    JsonObject,
    RunOutcome,
    TaskRecord,
)
from ancrel_task_runtime.ports import RunContextProtocol
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from pydantic import NonNegativeInt

from .cascade import SolverEvaluation
from .observations import ComparisonObservations
from .offline import (
    EVALUATION_CEILING,
    OfflineCodeMutator,
    OfflineComparisonEvaluator,
    structural_node,
)
from .receipts import BaselineReceipts
from .tiers import BUCKETS, DEV, FAMILIES, PACKAGE, PARAMETERS, SCHEDULER
from .workspace import SolverCodec, variant

WINDOW = "solver-window-v1"
GRID = MapElitesConfig(
    axes=(
        BehaviorAxisSpec(name="runtime_bucket", categories=BUCKETS),
        BehaviorAxisSpec(name="search_family", categories=FAMILIES),
    ),
    fitness_axes=(("optimality_gap", "minimize"), ("solve_time_ms", "minimize")),
)
ArchiveFactory = Callable[[str, MapElitesConfig], MapElitesArchivePort]
JudgeFactory = Callable[[str, int], SealedHoldoutEvaluator]
SCOPE = "solver"


class Options(BudgetLimits):
    max_llm_tokens: NonNegativeInt = 80000
    max_cost_usd: Quantity = 2.0
    max_sandbox_cpu_seconds: Quantity = 240.0
    max_wall_clock_seconds: Quantity = 600.0
    max_generations: NonNegativeInt = 3
    max_evaluations: NonNegativeInt = 3
    seed: int = 17
    archive: Literal["pareto", "map_elites"] = "map_elites"
    strategy: Literal["profile_guided", "parameter_tuning"] = "profile_guided"
    wait: bool = True

    def config(self, key: str, revision: str) -> EvolutionConfig:
        return EvolutionConfig(
            experiment_id=key,
            task_id=key,
            scope_id=SCOPE,
            base_revision=revision,
            incumbent_id="incumbent",
            seed=self.seed,
            budget_limits=BudgetLimits.model_validate(
                self.model_dump(include=set(BudgetLimits.model_fields))
            ),
            archive_kind=self.archive,
            max_holdout_queries_per_experiment=4,
        )


def preset_judge(
    root: Path, sealed_dir: Path, experiment: str, seed: int, worker_prefix: tuple[str, ...] = ()
) -> SealedProcessHoldoutEvaluator:
    return SealedProcessHoldoutEvaluator(
        sealed_dir,
        max_queries=4,
        quota_path=root / "quota.sqlite3",
        experiment_id=experiment,
        objective="optimality_gap",
        direction="minimize",
        seed=seed,
        scorer_path=PACKAGE / "sealed_score.py",
        worker_prefix=(
            *worker_prefix,
            "/usr/bin/env",
            f"SOLVER_ARTIFACTS={root / 'frozen'}",
            f"SOLVER_SEED={seed}",
        ),
    )


class Experiments:
    task_type = EvolutionLoop.task_type

    def __init__(
        self,
        root: Path,
        tasks: SQLiteTaskStore,
        codec: SolverCodec,
        evaluation: Callable[[int, SealedHoldoutEvaluator | None], SolverEvaluation],
        revision: Callable[[str], JsonObject],
        archive: ArchiveFactory | None,
        helper: HostExperimentHelperPort | None,
        provider: ModelProvider | None,
        judge: JudgeFactory | None,
        mutator: MutationOperator | None,
        comparison_observations: Path | None,
        receipts: BaselineReceipts | None,
    ) -> None:
        self.tasks, self.codec, self.evaluation, self.revision = tasks, codec, evaluation, revision
        self.archive, self.provider, self.judge = archive, provider, judge
        self.comparison_observations = comparison_observations
        self.receipts = receipts
        self.mutator = mutator
        self.experiment_host = ExperimentHost(
            root=root,
            tasks=tasks,
            decode_task_config=self._decode_task_config,
            helper=helper,
            prepare_loop=self._prepare_loop,
            after_run=self._remember_checkpoint_baseline,
        )
        self.helper = self.experiment_host.helper
        self.store = self.experiment_host.checkpoints
        self.dev_suite = "solver-dev-" + digest((DEV / "cases.jsonl").read_bytes())

    def _decode_task_config(self, head: TaskRecord, task_input: JsonObject) -> EvolutionConfig:
        return Options.model_validate(task_input["options"]).config(
            head.task_id, str(task_input["revision"])
        )

    async def _prepare_loop(
        self, config: EvolutionConfig, task_input: JsonObject
    ) -> EvolutionLoop:
        options = Options.model_validate(task_input["options"])
        return await self.loop(config.experiment_id, str(task_input["revision"]), options)

    def offline(self, request: ModelRequest, rng: random.Random) -> JsonObject:
        bundle = self.codec.ontology.normalize(
            {SCHEDULER: variant(rng.choice(FAMILIES[1:]), rng.randint(2, 8)).encode()}
        )
        return {
            "rationale": "Explore a seeded scheduling neighborhood",
            "full_payload": {**self.codec.baseline, **bundle},
        }

    async def loop(
        self, key: str, revision: str, options: Options, *, comparison: bool = False
    ) -> EvolutionLoop:
        config = options.config(key, revision)
        evaluator: CandidateEvaluator = self.evaluation(options.seed, None)
        if comparison and self.comparison_observations is not None:
            evaluator = ComparisonObservations(
                self.comparison_observations,
                evaluator,
                use_recorded_timing=self.provider is not None
                and not isinstance(self.provider, OfflineStubProvider),
            )
        check = self.experiment_host.load_raw(key)
        if check:
            incumbent = next(n for n in check.nodes if n.candidate_id == config.incumbent_id)
        else:
            incumbent = self.codec.freeze(config.incumbent_id, self.revision(revision))
            if self.receipts and (
                receipt := self.receipts.load(
                    self.receipts.key(revision, incumbent.artifact_sha256, options.seed)
                )
            ):
                incumbent = evaluated_candidate(incumbent, receipt, 0)
        provider = self.provider or OfflineStubProvider(options.seed, script=self.offline)
        archive = (
            self.archive(key, GRID) if options.archive == "map_elites" and self.archive else None
        )
        if options.archive == "map_elites" and archive is None:
            raise SandboxCapabilityUnavailableError("Configure a MAP-Elites archive factory")
        mutator = self.mutator
        if mutator is None:
            if options.strategy == "parameter_tuning":
                mutator = ParameterTuningMutator(
                    parameter_path=PARAMETERS,
                    parameter_specs={"priority_threshold": (0, 2, 3, 4, 5)},
                )
            elif isinstance(self.codec.scoped, ScopedCodeOntologyAdapter):
                operator = (
                    OfflineCodeMutator
                    if isinstance(provider, OfflineStubProvider)
                    else ProfileGuidedCodeMutator
                )
                mutator = operator(provider, ontology=self.codec.scoped)
            else:
                mutator = ReflectiveDiffMutator(provider, max_tokens=4096)
        return self.experiment_host.create_loop(
            config,
            {},
            incumbent=incumbent,
            evaluator=evaluator,
            codec=self.codec,
            archive=archive,
            mutator=mutator,
            mutation_budget=(
                usage(wall=15, generations=1)
                if isinstance(mutator, ParameterTuningMutator)
                else usage(tokens=24000, cost=0.05, wall=15, generations=1)
            ),
            evaluation_budget=EVALUATION_CEILING,
        )

    async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
        return await self.experiment_host.execute(ctx)

    def _remember_checkpoint_baseline(
        self, config: EvolutionConfig, checkpoint: EvolutionCheckpoint
    ) -> None:
        node = next(
            (n for n in checkpoint.nodes if n.candidate_id == config.incumbent_id), None
        )
        if node is not None:
            self._remember_node(config.base_revision, config.seed, node)

    def remember_baseline(self, loop: EvolutionLoop) -> None:
        self._remember_node(loop.config.base_revision, loop.config.seed, loop.incumbent)

    def _remember_node(self, base_revision: str, seed: int, node: CandidateNode) -> None:
        if self.receipts and node.eval_run_id and node.metrics:
            self.receipts.remember(
                self.receipts.key(base_revision, node.artifact_sha256, seed),
                CandidateEvaluation(
                    eval_run_id=node.eval_run_id,
                    verdict=node.verdict,
                    metrics=node.metrics,
                    tier_outcomes=node.tier_outcomes,
                    feedback=node.failure_summary or "",
                ),
            )

    def key(self, ctx: CommandContext, body: JsonObject) -> IdempotencyContext:
        return IdempotencyContext(
            scope_id=SCOPE,
            endpoint="experiment.run",
            idempotency_key=ctx.idempotency_key or ctx.command_id,
            request_digest=digest(canonical([ctx.actor, ctx.base_revision, body])),
        )

    async def run(
        self, ctx: CommandContext, body: JsonObject, revision: str, *, replay: bool = False
    ) -> JsonObject:
        options = Options.model_validate(body)
        if options.archive == "map_elites" and not self.archive:
            raise SandboxCapabilityUnavailableError("Configure a MAP-Elites archive factory")
        key = self.key(ctx, body)
        if replay:
            receipt = self.experiment_host.replay_receipt(key)
        else:
            receipt = self.experiment_host.queue_or_replay(
                CreateTaskRequest(
                    scope_id=SCOPE,
                    task_type=self.task_type,
                    payload={"revision": revision, "options": options.model_dump(mode="json")},
                    created_by=ctx.actor,
                    trace_id=ctx.trace_id,
                ),
                idempotency=key,
            )
        if options.wait:
            await self.experiment_host.wait_terminal(
                receipt.task_id, poll_seconds=0.1, timeout_seconds=None
            )
        return self.status(receipt.task_id)

    def status(self, key: str) -> JsonObject:
        task = self.tasks.get_task_head(key)
        check = self.experiment_host.load(key)
        result: JsonObject = (
            check.experiment.model_dump(mode="json")
            if check
            else {"experiment_id": key, "task_id": key, "status": task.status}
        )
        if task.status in ("failed", "cancelled"):
            result["status"] = task.status
        return result

    def winner(self, key: str) -> CandidateNode:
        check = self.experiment_host.load_raw(key)
        if check is None or check.experiment.status not in ("succeeded", "budget_exhausted"):
            raise RecordNotFoundError("Experiment has no frozen winner")
        winner = self.helper.summarize_arm("reflective_evolution", check).winner_candidate_id
        for node in check.nodes:
            if node.candidate_id == winner and node.verdict == "passed":
                return node
        raise RecordNotFoundError("No feasible development winner")

    def inspect(self, key: str, view: str) -> JsonObject:
        check = self.experiment_host.load_raw(key)
        if not check or not check.experiment.archive_snapshot:
            self.tasks.get_task_head(key)
            return {"nodes": [], "cells": {}, "frontier_ids": []}
        snap = check.experiment.archive_snapshot
        nodes = check.nodes
        cells = dict(snap.cells)
        if snap.archive_kind == "pareto":
            # Present the same configured grid as a projection for a Pareto-only experiment.
            for n in sorted(
                nodes,
                key=lambda n: (
                    tuple(a.value for a in n.metrics.objectives) if n.metrics else (),
                    n.candidate_id,
                ),
            ):
                if n.verdict == "passed" and n.metrics and n.metrics.hard_invariants_passed:
                    coords = n.metrics.behavior_descriptors
                    cell = json.dumps(
                        [coords.get(a.name) for a in GRID.axes], separators=(",", ":")
                    )
                    cells.setdefault(cell, n.candidate_id)
        frontier = snap.frontier_ids
        if snap.archive_kind == "map_elites":
            # The wire snapshot indexes all cell elites, including dominated niches.
            pareto = LineageParetoArchive(key)
            for node in nodes:
                if node.candidate_id in snap.frontier_ids:
                    pareto.add(node)
            frontier = tuple(node.candidate_id for node in pareto.frontier())
        ids = frontier if view == "pareto" else tuple(cells.values()) if view == "grid" else ()
        return {
            "archive_kind": snap.archive_kind,
            "cells": dict(cells.items()),
            "frontier_ids": list(frontier),
            "archive_snapshot": snap.model_dump(mode="json"),
            "nodes": [
                n.model_dump(mode="json", exclude={"draft_ref"})
                for n in nodes
                if view == "all" or n.candidate_id in ids
            ],
        }

    async def compare(self, revision: str, options: Options) -> JsonObject:
        if self.judge is None:
            raise SandboxCapabilityUnavailableError("Configure a sealed judge for comparison")
        if options.strategy != "profile_guided":
            raise ValueError("Fair comparison requires the common profile-guided model")
        key = digest(
            canonical(
                [
                    self.codec.ontology.compute_digest(self.revision(revision)),
                    self.dev_suite,
                    WINDOW,
                    options.model_dump(exclude={"wait"}),
                    self.provider.model_name if self.provider else "offline-v1",
                ]
            )
        )
        loop = await self.loop(key, revision, options, comparison=True)
        # Establish the common starting point once under its own durable budget.
        await loop.run(arm="incumbent")
        if loop.incumbent.status != "evaluated":
            raise ValueError("Budget cannot fund the common incumbent evaluation")
        self.remember_baseline(loop)
        if isinstance(loop.mutator, ReflectiveDiffMutator) and isinstance(
            loop.mutator.provider, OfflineStubProvider
        ):
            loop.incumbent = structural_node(loop.incumbent)
            loop.evaluator = OfflineComparisonEvaluator(loop.evaluator)
            if self.archive and options.archive == "map_elites":
                grid = MapElitesConfig(axes=(GRID.axes[1],), fitness_axes=(GRID.fitness_axes[0],))
                loop.archive = self.archive(key, grid)
        result = await self.experiment_host.compare(
            loop=loop,
            judge=self.judge(key, options.seed),
            objective="optimality_gap",
            comparison_id=key,
            dev_suite_id=self.dev_suite,
            holdout_window_id=WINDOW,
        )
        return result.model_dump(mode="json")
