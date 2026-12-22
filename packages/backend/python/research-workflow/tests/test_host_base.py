"""Smoke tests for shared HostServices, WorkerHost, and optional ExperimentHost interfaces."""

from __future__ import annotations

from pathlib import Path

from ancrel_research_workflow.experiments import ExperimentHost
from ancrel_research_workflow.host import HostServices, WorkerHost
from ancrel_rsi_evolution.models import BudgetLimits, EvolutionConfig
from ancrel_rsi_kernel.models import UnifiedDiffPayload
from ancrel_rsi_kernel.ports import CommitAdapter
from ancrel_rsi_kernel.ports.commit import ApplyResult, CommitIdentity
from ancrel_rsi_kernel.storage import KernelDatabase
from ancrel_task_runtime.models import CreateTaskRequest, JsonObject
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore


class _DummyOntology:
    def serialize(self, bundle: JsonObject) -> bytes:
        import json

        return json.dumps(bundle, sort_keys=True).encode("utf-8")

    def deserialize(self, raw: bytes) -> JsonObject:
        import json

        data = json.loads(raw.decode("utf-8"))
        assert isinstance(data, dict)
        return data

    def validate(self, bundle: JsonObject) -> None:
        return None

    def compute_diff(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload:
        return UnifiedDiffPayload(diff="", label="empty")


class _DummyCommit(CommitAdapter):
    def __init__(self, db: KernelDatabase) -> None:
        self.db = db

    def current_digest(self, target_uri: str) -> str:
        return "0" * 64

    def apply_conditional(
        self,
        target_uri: str,
        expected_pre_digest: str,
        content: bytes,
        identity: CommitIdentity,
    ) -> ApplyResult:
        return ApplyResult(applied=True, observed_digest="0" * 64)

    def revert_conditional(
        self,
        target_uri: str,
        expected_post_digest: str,
        content: bytes,
        identity: CommitIdentity,
    ) -> ApplyResult:
        return ApplyResult(applied=True, observed_digest="0" * 64)


def test_host_services_and_worker_host_smoke(tmp_path: Path) -> None:
    svc = HostServices.open(
        root=tmp_path / "host",
        scope="demo",
        ontology=_DummyOntology(),  # type: ignore[arg-type]
        commit_factory=_DummyCommit,
        validator=lambda schema, payload: None,
    )
    svc.startup()
    assert svc.scope == "demo"

    store = SQLiteTaskStore(tmp_path / "tasks.sqlite3")
    worker = WorkerHost(store, owns_store=True, commands=svc.commands, reconciler=svc.reconciler)
    worker.startup()
    worker.close()


def test_experiment_host_queued_overlay_smoke(tmp_path: Path) -> None:
    store = SQLiteTaskStore(tmp_path / "tasks.sqlite3")
    store.migrate()
    receipt = store.create_task(
        CreateTaskRequest(
            scope_id="demo",
            task_type="rsi.evolution",
            payload={"experiment_id": "exp-1", "base_revision": "rev-1"},
            created_by="tester",
            trace_id="tr-1",
        )
    )

    def decode(payload: JsonObject) -> EvolutionConfig:
        return EvolutionConfig(
            experiment_id=receipt.task_id,
            task_id=receipt.task_id,
            scope_id="demo",
            base_revision="rev-1",
            incumbent_id="inc",
            seed=7,
            budget_limits=BudgetLimits(
                max_llm_tokens=100,
                max_cost_usd=1.0,
                max_sandbox_cpu_seconds=10.0,
                max_wall_clock_seconds=10.0,
                max_generations=1,
                max_evaluations=1,
            ),
            archive_kind="pareto",
            max_holdout_queries_per_experiment=4,
        )

    exp_host = ExperimentHost(root=tmp_path, tasks=store, decode_config=decode)
    cp = exp_host.load(receipt.task_id)
    assert cp is not None
    assert cp.experiment.status == "queued"
    assert exp_host.load_raw(receipt.task_id) is None
