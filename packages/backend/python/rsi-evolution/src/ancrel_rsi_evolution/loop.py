"""Durable search over immutable host drafts. Each reservation precedes external I/O."""

import asyncio
import sqlite3
import time
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal
from uuid import uuid4

from ancrel_task_runtime.context import TaskCancelledError
from ancrel_task_runtime.errors import StaleFenceError
from ancrel_task_runtime.models import RunOutcome
from ancrel_task_runtime.ports import RunContextProtocol

from .archive import LineageParetoArchive
from .budget import BudgetController, total, usage
from .errors import BudgetExhaustedError
from .models import (
    ArmId,
    BudgetUsage,
    CandidateEvaluation,
    CandidateNode,
    CascadeTierOutcome,
    EvolutionCheckpoint,
    EvolutionConfig,
    Experiment,
    MutationContext,
)
from .mutators import ReflectiveDiffMutator
from .ports import (
    CandidateArchive,
    CandidateEvaluator,
    EvolutionCandidateCodec,
    ExperimentStore,
    MutationOperator,
)


class SQLiteExperimentStore:
    """Fenced checkpoints. Use a higher lease fence for each ownership transfer."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._writer = uuid4().hex
        with closing(sqlite3.connect(path)) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS experiments "
                "(id TEXT PRIMARY KEY, fence INTEGER NOT NULL, checkpoint TEXT NOT NULL, "
                "writer TEXT NOT NULL)"
            )

    def save(self, checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        with closing(sqlite3.connect(self.path)) as db, db:
            written = db.execute(
                "INSERT INTO experiments VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE "
                "SET fence=excluded.fence, checkpoint=excluded.checkpoint, writer=excluded.writer "
                "WHERE fence<excluded.fence OR (writer=excluded.writer AND fence=excluded.fence)",
                (
                    checkpoint.experiment.experiment_id,
                    fence_token,
                    checkpoint.model_dump_json(),
                    self._writer,
                ),
            )
            if written.rowcount != 1:
                raise StaleFenceError("Experiment writer lost its lease")

    def load(self, experiment_id: str) -> EvolutionCheckpoint | None:
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute(
                "SELECT checkpoint FROM experiments WHERE id=?", (experiment_id,)
            ).fetchone()
            return EvolutionCheckpoint.model_validate_json(row[0]) if row else None


def _winner(frontier: tuple[CandidateNode, ...], incumbent: CandidateNode) -> str | None:
    # The host declares objective priority through its axis order; tie-break by stable identity.
    if not frontier:
        return None
    metrics = (
        incumbent.metrics
        if incumbent.verdict == "passed"
        and incumbent.metrics
        and incumbent.metrics.hard_invariants_passed
        else frontier[0].metrics
    )
    assert metrics
    priorities = tuple(a.name for a in metrics.objectives)

    def key(node: CandidateNode) -> tuple[tuple[float, ...], str]:
        assert node.metrics
        values = {
            a.name: -a.value if a.direction == "maximize" else a.value
            for a in node.metrics.objectives
        }
        return tuple(values[name] for name in priorities), node.candidate_id

    return min(frontier, key=key).candidate_id


def evaluated_candidate(
    proposed: CandidateNode, result: CandidateEvaluation, elapsed: float
) -> CandidateNode:
    tiers = list(result.tier_outcomes)
    failed = result.verdict != "passed" or not result.metrics.hard_invariants_passed
    if result.feedback and not failed:
        # An evaluator may pass the candidate and still report missed development cases.
        # Preserve that feedback across restarts in the development evidence record.
        for index, tier in enumerate(tiers):
            if tier.tier == "tier1_dev_benchmark":
                tiers[index] = tier.model_copy(
                    update={
                        "bottleneck_profile": {
                            **tier.bottleneck_profile,
                            "evaluation_feedback": result.feedback,
                        }
                    }
                )
                break
        else:
            tiers.append(
                CascadeTierOutcome(
                    tier="tier1_dev_benchmark",
                    verdict=result.verdict,
                    trust_level="partial",
                    duration_ms=int(elapsed * 1000),
                    metrics=result.metrics,
                    bottleneck_profile={"evaluation_feedback": result.feedback},
                )
            )
    return proposed.model_copy(
        update={
            "eval_run_id": result.eval_run_id,
            "status": "evaluated",
            "verdict": result.verdict,
            "metrics": result.metrics,
            "tier_outcomes": tuple(tiers),
            "failure_summary": result.feedback if failed else None,
        }
    )


class EvolutionLoop:
    task_type = "rsi.evolution"

    def __init__(
        self,
        *,
        config: EvolutionConfig,
        incumbent: CandidateNode,
        codec: EvolutionCandidateCodec,
        evaluator: CandidateEvaluator,
        mutator: MutationOperator,
        store: ExperimentStore,
        mutation_budget: BudgetUsage,
        evaluation_budget: BudgetUsage,
        archive: CandidateArchive | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if incumbent.candidate_id != config.incumbent_id:
            raise ValueError("The frozen incumbent must match the configured ID")
        if mutation_budget.consumed_generations != 1 or evaluation_budget.consumed_evaluations != 1:
            raise ValueError(
                "Reserve one generation per mutation and one evaluation per evaluation"
            )
        self.config = config
        self.incumbent = incumbent
        self.codec = codec
        self.evaluator = evaluator
        self.mutator = mutator
        self.store = store
        self.mutation_budget = mutation_budget
        self.evaluation_budget = evaluation_budget
        self.archive = (
            archive if archive is not None else LineageParetoArchive(config.experiment_id)
        )
        self.clock = clock
        self._lock = asyncio.Lock()
        if self.archive.snapshot().archive_kind != config.archive_kind:
            raise ValueError("Archive does not implement the configured strategy")

    async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
        if ctx.lease.task_id != self.config.task_id:
            raise ValueError("Task does not own this experiment")
        experiment = await self.run(ctx=ctx, fence_token=ctx.lease.fence)
        return RunOutcome(
            status="cancelled" if experiment.status == "cancelled" else "succeeded",
            payload=experiment.model_dump(mode="json"),
        )

    async def run(
        self,
        *,
        fence_token: int = 1,
        ctx: RunContextProtocol | None = None,
        arm: ArmId = "reflective_evolution",
    ) -> Experiment:
        async with self._lock:
            return await self._search(fence_token, ctx, arm)

    async def _search(self, fence: int, ctx: RunContextProtocol | None, arm: ArmId) -> Experiment:
        cfg = self.config
        budget = BudgetController(cfg.experiment_id, cfg.budget_limits)
        checkpoint = self.store.load(cfg.experiment_id)
        nodes = {self.incumbent.candidate_id: self.incumbent}
        created = datetime.now(UTC)
        pending = None
        if checkpoint:
            previous = checkpoint.experiment
            if (
                previous.seed,
                previous.task_id,
                previous.scope_id,
                previous.base_revision,
                previous.incumbent_id,
                previous.budget_limits,
            ) != (
                cfg.seed,
                cfg.task_id,
                cfg.scope_id,
                cfg.base_revision,
                cfg.incumbent_id,
                cfg.budget_limits,
            ):
                raise ValueError("Checkpoint does not match frozen experiment inputs")
            budget.restore(checkpoint.budget)
            assert previous.archive_snapshot is not None
            nodes = {n.candidate_id: n for n in checkpoint.nodes}
            if nodes[cfg.incumbent_id].artifact_sha256 != self.incumbent.artifact_sha256:
                raise ValueError("Incumbent digest differs from checkpoint")
            self.archive.restore(
                previous.archive_snapshot,
                tuple(n for n in nodes.values() if n.status == "evaluated"),
            )
            if previous.status != "running":
                return previous
            pending = checkpoint.next_operation_id
            created = previous.created_at
        elif self.incumbent.status == "evaluated":
            self.archive.add(self.incumbent)

        def save(
            status: Literal["running", "budget_exhausted", "cancelled", "succeeded"],
            next_op: str | None,
        ) -> Experiment:
            if ctx:
                ctx.assert_fence()
            snapshot = self.archive.snapshot()
            frontier = self.archive.frontier()
            if isinstance(self.archive, LineageParetoArchive):
                nodes.update((n.candidate_id, n) for n in self.archive.nodes())
            ref = f"{cfg.experiment_id}/{len(nodes)}/{next_op or status}"
            exp = Experiment(
                experiment_id=cfg.experiment_id,
                task_id=cfg.task_id,
                scope_id=cfg.scope_id,
                base_revision=cfg.base_revision,
                incumbent_id=cfg.incumbent_id,
                seed=cfg.seed,
                status=status,
                created_at=created,
                updated_at=datetime.now(UTC),
                budget_usage=budget.usage(),
                budget_limits=cfg.budget_limits,
                checkpoint_ref=ref,
                best_candidate_id=_winner(frontier, self.incumbent),
                archive_snapshot=snapshot,
            )
            receipt = EvolutionCheckpoint(
                experiment=exp,
                nodes=tuple(nodes.values()),
                budget=budget.snapshot(),
                next_operation_id=next_op,
            )
            self.store.save(receipt, fence_token=fence)
            if ctx:
                ctx.save_checkpoint(ref)
                ctx.emit(
                    "progress",
                    {
                        "experiment_id": cfg.experiment_id,
                        "status": status,
                        "next_operation_id": next_op,
                        "evaluated": snapshot.total_evaluated,
                    },
                )
            return exp

        def check() -> None:
            if ctx:
                ctx.check_cancelled()

        def remaining_wall() -> float:
            elapsed = (datetime.now(UTC) - created).total_seconds()
            return max(0.0, cfg.budget_limits.max_wall_clock_seconds - elapsed)

        async def evaluate(proposed: CandidateNode, eval_id: str) -> CandidateNode:
            started = self.clock()
            async with asyncio.timeout(
                min(remaining_wall(), self.evaluation_budget.consumed_wall_clock_seconds)
            ):
                result = await self.evaluator.evaluate(proposed, operation_id=eval_id)
            meter = result.metrics.cost_metrics or usage()
            actual = meter.model_copy(
                update={
                    "consumed_evaluations": 1,
                    "consumed_wall_clock_seconds": max(
                        self.clock() - started, meter.consumed_wall_clock_seconds
                    ),
                }
            )
            budget.commit(eval_id, actual, fence_token=fence)
            node = evaluated_candidate(proposed, result, actual.consumed_wall_clock_seconds)
            self.archive.add(node)
            nodes[proposed.candidate_id] = node
            return node

        try:
            if pending:
                # Publish the new lease before re-entering any interrupted operation.
                save("running", pending)
            self.incumbent = nodes[cfg.incumbent_id]
            if self.incumbent.status == "proposed":
                check()
                baseline_id = cfg.experiment_id + "/baseline"
                if pending == baseline_id:
                    # Its reserved ceiling covers ambiguous delivery after a crash.
                    raise BudgetExhaustedError("Baseline execution was interrupted")
                budget.reserve(baseline_id, self.evaluation_budget, fence_token=fence)
                save("running", baseline_id)
                self.incumbent = await evaluate(self.incumbent, baseline_id)
                save("running", None)
            while True:
                check()
                count = sum(n.status == "evaluated" for n in nodes.values()) - 1
                if arm == "incumbent" or (arm == "single_shot" and count == 1):
                    return save("succeeded", None)
                if remaining_wall() <= 0:
                    raise BudgetExhaustedError("Experiment wall deadline reached")
                step = count + 1
                candidate_id = f"{cfg.experiment_id}/{arm}/{step}"
                mutation_id, eval_id = candidate_id + "/mutate", candidate_id + "/evaluate"
                seed = cfg.seed + count
                independent = arm in ("single_shot", "best_of_n")
                generations = int(not independent or count == 0)
                ceiling = self.mutation_budget.model_copy(
                    update={"consumed_generations": generations}
                )
                proposed = nodes.get(candidate_id)
                if pending is None:
                    # Reserve the whole iteration atomically before paying for a proposal.
                    if not total(budget.usage(), ceiling, self.evaluation_budget).fits(
                        cfg.budget_limits
                    ):
                        raise BudgetExhaustedError(
                            "Insufficient budget for another complete iteration"
                        )
                elif pending not in (mutation_id, eval_id):
                    raise ValueError("Checkpoint has an unexpected operation")
                if proposed is None:
                    parents = self.archive.select_parents(2, seed)
                    parent = self.incumbent if independent or not parents else parents[0]
                    family = {parent.candidate_id, *parent.parent_ids}
                    contrasts = tuple(
                        n
                        for n in nodes.values()
                        if n.failure_summary and family.intersection(n.parent_ids)
                    )
                    siblings = () if independent else (*parents[1:], *contrasts[-2:])
                    context = MutationContext(
                        operation_id=mutation_id,
                        parent=parent,
                        parent_payload=self.codec.payload(parent),
                        feedback=parent.failure_summary or "",
                        siblings=siblings,
                        sibling_payloads={n.candidate_id: self.codec.payload(n) for n in siblings},
                        rng_seed=seed,
                    )
                    request = (
                        self.mutator.prepare_request(context, ceiling)
                        if isinstance(self.mutator, ReflectiveDiffMutator)
                        else None
                    )
                    if pending is None:
                        budget.reserve(mutation_id, ceiling, fence_token=fence)
                        budget.reserve(eval_id, self.evaluation_budget, fence_token=fence)
                        save("running", mutation_id)
                    started = self.clock()
                    async with asyncio.timeout(
                        min(remaining_wall(), ceiling.consumed_wall_clock_seconds)
                    ):
                        if request is not None and isinstance(self.mutator, ReflectiveDiffMutator):
                            proposal = await self.mutator.propose_prepared(context, request)
                        else:
                            proposal = await self.mutator.propose(context)
                    proposed = self.codec.materialize(parent, proposal, candidate_id=candidate_id)
                    if (
                        proposed.candidate_id != candidate_id
                        or proposed.status != "proposed"
                        or proposed.parent_ids
                        != (parent.candidate_id, *proposal.additional_parent_ids)
                    ):
                        raise ValueError("Codec returned an unrelated draft")
                    stats = proposal.model_usage
                    actual = usage(
                        tokens=stats.prompt_tokens + stats.completion_tokens if stats else 0,
                        cost=stats.estimated_cost_usd if stats else 0,
                        wall=self.clock() - started,
                        generations=generations,
                    )
                    budget.commit(mutation_id, actual, fence_token=fence)
                    nodes[candidate_id] = proposed
                    save("running", eval_id)
                check()
                await evaluate(proposed, eval_id)
                pending = None
                save("running", None)
        except (BudgetExhaustedError, TimeoutError):
            return save("budget_exhausted", None)
        except TaskCancelledError:
            return save("cancelled", None)
