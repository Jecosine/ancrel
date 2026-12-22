"""ExperimentHost parity tests for checkpoint overlay, replay, Prompt Studio, and Solver."""

from __future__ import annotations

from pathlib import Path

import pytest
from ancrel_research_workflow.experiments import ExperimentHost
from ancrel_rsi_evolution.models import BudgetLimits, EvolutionConfig
from ancrel_rsi_kernel.errors import DeliveryUnknownError
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_kernel.storage import canonical, digest
from ancrel_rsi_solver_starter.app import create_app as create_solver_app
from ancrel_rsi_studio_template.app import create_app as create_studio_app
from ancrel_rsi_studio_template.live_experiments import LiveExperiments
from ancrel_task_runtime.errors import TaskRuntimeError
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    JsonObject,
    TaskRecord,
)
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from fastapi.testclient import TestClient


def _limits() -> BudgetLimits:
    return BudgetLimits(
        max_llm_tokens=1000,
        max_cost_usd=1.0,
        max_sandbox_cpu_seconds=10.0,
        max_wall_clock_seconds=60.0,
        max_generations=2,
        max_evaluations=2,
    )


def test_experiment_host_decode_overlay_and_replay_denial(tmp_path: Path) -> None:
    store = SQLiteTaskStore(tmp_path / "tasks.sqlite3")
    store.migrate()
    idem = IdempotencyContext(
        scope_id="demo",
        endpoint="experiment.run",
        idempotency_key="k1",
        request_digest=digest(b'{"a":1}'),
    )
    receipt = store.create_task(
        CreateTaskRequest(
            scope_id="demo",
            task_type="rsi.evolution",
            payload={"base_revision": "rev-1"},
            created_by="tester",
            trace_id="tr-1",
        ),
        idempotency=idem,
    )

    def decode(head: TaskRecord, payload: JsonObject) -> EvolutionConfig:
        return EvolutionConfig(
            experiment_id=head.task_id,
            task_id=head.task_id,
            scope_id=head.scope_id,
            base_revision=str(payload["base_revision"]),
            incumbent_id="inc",
            seed=7,
            budget_limits=_limits(),
            archive_kind="pareto",
            max_holdout_queries_per_experiment=4,
        )

    host = ExperimentHost(root=tmp_path, tasks=store, decode_task_config=decode)
    # Raw checkpoint stays None while queued; overlay reports queued.
    assert host.load_raw(receipt.task_id) is None
    overlay = host.load(receipt.task_id)
    assert overlay is not None
    assert overlay.experiment.status == "queued"

    # Valid receipt replays cleanly.
    replayed = host.replay_receipt(idem)
    assert replayed.task_id == receipt.task_id

    # Missing receipt raises DeliveryUnknownError (never queues on unknown result).
    missing = IdempotencyContext(
        scope_id="demo",
        endpoint="experiment.run",
        idempotency_key="missing-key",
        request_digest=digest(b"{}"),
    )
    with pytest.raises(DeliveryUnknownError):
        host.replay_receipt(missing)
    store.close()


def test_prompt_studio_live_experiments_facade_parity(tmp_path: Path) -> None:
    app = create_studio_app(workspace=tmp_path / "ws", data_dir=tmp_path / "data")
    with TestClient(app) as client:
        live = app.state.studio.experiments
        assert isinstance(live, LiveExperiments)
        assert live.store is live
        assert live.checkpoints is live.experiment_host.checkpoints
        base = client.get("/api/v1/scopes").json()["scopes"][0]["accepted_revision"]

        resp = client.post(
            "/api/v1/experiments",
            headers={"Idempotency-Key": "studio-exp-1"},
            json={
                "base_revision": base,
                "max_generations": 1,
                "max_evaluations": 1,
                "seed": 42,
                "wait": True,
            },
        )
        assert resp.status_code == 200
        exp = resp.json()
        assert exp["status"] in ("succeeded", "budget_exhausted")
        assert live.experiment_host.load_raw(exp["experiment_id"]) is not None

        # Replay with same idempotency key returns identical experiment ID
        replay = client.post(
            "/api/v1/experiments",
            headers={"Idempotency-Key": "studio-exp-1"},
            json={
                "base_revision": base,
                "max_generations": 1,
                "max_evaluations": 1,
                "seed": 42,
                "wait": True,
            },
        )
        assert replay.status_code == 200
        assert replay.json()["experiment_id"] == exp["experiment_id"]


@pytest.mark.asyncio
async def test_prompt_studio_wait_raises_on_failed_task(tmp_path: Path) -> None:
    app = create_studio_app(workspace=tmp_path / "ws", data_dir=tmp_path / "data")
    with TestClient(app):
        live: LiveExperiments = app.state.studio.experiments
        base = app.state.studio.drafts.accepted("support-summary").revision_id
        receipt = live.experiment_host.queue_or_replay(
            CreateTaskRequest(
                scope_id="support-summary",
                task_type=live.task_type,
                payload={
                    "options": {
                        "base_revision": base,
                        "max_generations": 1,
                        "max_evaluations": 1,
                        "seed": 1,
                        "wait": True,
                    },
                    "inputs": {"model": "wrong-model"},
                    "binding_version": None,
                },
                created_by="agent",
                trace_id="tr-fail",
            )
        )
        with pytest.raises(TaskRuntimeError, match="Experiment worker failed"):
            await live.result(receipt.task_id, wait=True)


def test_solver_experiments_supplied_body_digest_and_facade_parity(tmp_path: Path) -> None:
    app = create_solver_app(root=tmp_path / "solver", mode="dev_trusted_local")
    with TestClient(app) as client:
        exp_svc = app.state.host.experiments
        assert exp_svc.store is exp_svc.experiment_host.checkpoints
        base = client.get("/api/v1/scope").json()["accepted_revision"]

        # Supplied-body idempotency digest contract preserved for Solver
        body: JsonObject = {"max_generations": 1, "max_evaluations": 1, "seed": 17}
        ctx = CommandContext(
            command_id="cmd-s1",
            trace_id="tr-s1",
            scope_id="solver",
            actor="agent",
            capabilities=["experiment.run"],
            base_revision=base,
            idempotency_key="solver-k1",
        )
        key = exp_svc.key(ctx, body)
        assert key.request_digest == digest(canonical([ctx.actor, ctx.base_revision, body]))
        assert key.request_digest != digest(canonical([ctx.actor, ctx.base_revision, {}]))

        resp = client.post(
            "/api/v1/experiments",
            headers={"Idempotency-Key": "solver-exp-1"},
            json={
                "base_revision": base,
                "max_generations": 1,
                "max_evaluations": 1,
                "seed": 17,
                "wait": True,
            },
        )
        assert resp.status_code == 200
        exp = resp.json()
        assert exp["status"] in ("succeeded", "budget_exhausted")
        assert exp_svc.experiment_host.load_raw(exp["experiment_id"]) is not None
        assert exp_svc.status(exp["experiment_id"])["experiment_id"] == exp["experiment_id"]
        assert exp_svc.winner(exp["experiment_id"]).verdict == "passed"
