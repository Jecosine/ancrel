"""Host parity tests for HostServices, WorkerHost, Prompt Studio, and Solver Starter."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from ancrel_research_workflow.host import HostServices, WorkerHost
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError, RevisionConflictError
from ancrel_rsi_kernel.models import CommandContext, UnifiedDiffPayload, VerbSpec
from ancrel_rsi_kernel.ports import CommitAdapter
from ancrel_rsi_kernel.ports.commit import ApplyResult, CommitIdentity
from ancrel_rsi_kernel.redaction import RedactionPolicy
from ancrel_rsi_kernel.storage import KernelDatabase, digest
from ancrel_rsi_solver_starter.app import create_app as create_solver_app
from ancrel_rsi_solver_starter.cascade import SolverEvaluation
from ancrel_rsi_solver_starter.host import Host as SolverHost
from ancrel_rsi_solver_starter.policy import scoped_ontology
from ancrel_rsi_solver_starter.release import PublishedBundles
from ancrel_rsi_solver_starter.tiers import WORKSPACE, BenchmarkTier, Execution
from ancrel_rsi_solver_starter.workspace import SolverCodec
from ancrel_rsi_studio_template.adapters.commit import (
    PromptApprovalPolicy,
    WorkspaceFileCommitAdapter,
)
from ancrel_rsi_studio_template.app import create_app as create_studio_app
from ancrel_rsi_studio_template.durable import DurableStudio
from ancrel_rsi_studio_template.durable_tasks import EvaluationTasks
from ancrel_task_runtime.models import JsonObject
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from fastapi.testclient import TestClient


class _DummyOntology:
    def serialize(self, bundle: JsonObject) -> bytes:
        return json.dumps(bundle, sort_keys=True).encode("utf-8")

    def deserialize(self, raw: bytes) -> JsonObject:
        data = json.loads(raw.decode("utf-8"))
        assert isinstance(data, dict)
        return data

    def validate(self, bundle: JsonObject) -> tuple[str, ...]:
        return ()

    def compute_digest(self, bundle: JsonObject) -> str:
        return digest(self.serialize(bundle))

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


def test_host_services_init_timing_and_scope_checks(tmp_path: Path) -> None:
    events: list[str] = []

    def init(svc: HostServices) -> None:
        events.append("init")

    svc_deferred = HostServices.open(
        root=tmp_path / "deferred",
        scope="alpha",
        ontology=_DummyOntology(),  # type: ignore[arg-type]
        commit_factory=_DummyCommit,
        validator=lambda schema, payload: None,
        initializer=init,
        initialize_on_open=False,
    )
    assert events == []
    svc_deferred.startup()
    assert events == ["init"]

    other_rev = svc_deferred.drafts.initialize("other-scope", {"a": 1})
    draft = svc_deferred.drafts.open("other-scope", other_rev.revision_id)
    with pytest.raises(CapabilityUnauthorizedError):
        svc_deferred.snapshot(draft.draft_id)
    with pytest.raises(CapabilityUnauthorizedError):
        svc_deferred.revision_bundle(draft.base_revision)

    # Tampered draft bytes trigger RevisionConflictError on snapshot
    alpha_rev = svc_deferred.drafts.initialize("alpha", {"a": 1})
    alpha_draft = svc_deferred.drafts.open("alpha", alpha_rev.revision_id)
    with svc_deferred.db.transaction(write=True) as db:
        db.execute(
            "UPDATE drafts SET material=? WHERE id=?",
            (b'{"a":2}', alpha_draft.draft_id),
        )
    with pytest.raises(RevisionConflictError):
        svc_deferred.snapshot(alpha_draft.draft_id)


@pytest.mark.asyncio
async def test_worker_host_lifecycle_and_ownership(tmp_path: Path) -> None:
    calls: list[str] = []

    class _TrackingStore(SQLiteTaskStore):
        closed = False

        def migrate(self) -> None:
            calls.append("migrate")
            super().migrate()

        def recover_expired_leases(self, now: datetime) -> int:
            calls.append("recover")
            return super().recover_expired_leases(now)

        def close(self) -> None:
            self.closed = True
            super().close()

    svc = HostServices.open(
        root=tmp_path / "svc",
        scope="s",
        ontology=_DummyOntology(),  # type: ignore[arg-type]
        commit_factory=_DummyCommit,
        validator=lambda schema, payload: None,
    )
    borrowed = _TrackingStore(tmp_path / "borrowed.sqlite3")
    worker_borrowed = WorkerHost(
        borrowed,
        owns_store=False,
        commands=svc.commands,
        reconciler=svc.reconciler,
        startup_hooks=[lambda: calls.append("hook")],
    )

    async def _echo(name: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        return {"ok": True}

    worker_borrowed.register_verbs(
        [
            VerbSpec(
                name="ping",
                capability="ping",
                input_schema={"type": "object"},
                human_only=False,
                idempotency_scope="s",
            )
        ],
        _echo,
    )
    await worker_borrowed.start()
    await worker_borrowed.stop()
    worker_borrowed.close()
    assert calls[:3] == ["migrate", "hook", "recover"]
    assert borrowed.closed is False
    borrowed.close()

    owned = _TrackingStore(tmp_path / "owned.sqlite3")
    worker_owned = WorkerHost(owned, owns_store=True)
    worker_owned.startup()
    worker_owned.close()
    assert owned.closed is True


def test_prompt_studio_durable_host_parity(tmp_path: Path) -> None:
    workspace = tmp_path / "studio-ws"
    root = tmp_path / "studio-data"
    root.mkdir(parents=True)
    store = SQLiteTaskStore(root / "tasks.sqlite3")
    studio = DurableStudio(
        root=root,
        store=store,
        commit=WorkspaceFileCommitAdapter(workspace),
        policy=PromptApprovalPolicy(),
        agent=None,
        clock=lambda: datetime.now(UTC),
        redaction=RedactionPolicy(()),
        before_execute=None,
        lease_seconds=30,
        poll_seconds=0.05,
    )
    assert isinstance(studio.services, HostServices)
    assert isinstance(studio.worker, WorkerHost)
    assert studio.db is studio.services.db
    assert studio.drafts is studio.services.drafts
    assert studio.previews is studio.services.previews
    assert studio.previews.ttl == timedelta(seconds=300)
    assert studio.runner is studio.worker.runner

    studio.startup()
    with studio.db.transaction() as db:
        row = db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='prompt_previews'"
        ).fetchone()
        assert row is not None
    accepted = studio.drafts.accepted("support-summary")
    bundle = studio.revision_bundle(accepted.revision_id)
    assert "system.md" in bundle

    # Empty-body idempotency digest contract preserved for Prompt Studio
    ctx = CommandContext(
        command_id="cmd-1",
        trace_id="tr-1",
        scope_id="support-summary",
        actor="agent",
        capabilities=["experiment.run"],
        idempotency_key="idem-1",
        base_revision=accepted.revision_id,
    )
    idem = EvaluationTasks.idempotency(ctx, {}, "experiment.run")
    assert idem.request_digest == digest(b'["agent","' + accepted.revision_id.encode() + b'",{}]')
    store.close()

    # App lifespan starts/stops WorkerHost cleanly and owns its store
    app = create_studio_app(workspace=tmp_path / "app-ws", data_dir=tmp_path / "app-data")
    with TestClient(app) as client:
        resp = client.get("/api/v1/health")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"
        assert app.state.studio.previews.ttl == timedelta(seconds=300)


def test_solver_host_parity_and_sandbox_denial(tmp_path: Path) -> None:
    root = tmp_path / "solver-data"
    root.mkdir(parents=True)
    execution = Execution("dev_trusted_local", None)
    codec = SolverCodec(
        root / "frozen",
        scoped_ontology(ScopedCodeOntologyAdapter, WORKSPACE),
        presets_only=True,
    )

    def evaluate(seed: int, judge: object | None) -> SolverEvaluation:
        tier0 = BenchmarkTier("tier0_invariants", execution, codec.directory, seed=seed)
        tier1 = BenchmarkTier("tier1_dev_benchmark", execution, codec.directory, seed=seed)
        return SolverEvaluation(tier0, tier1, local=True, cascade=None, sealed=None)

    host = SolverHost(root, codec, execution, evaluate)
    assert isinstance(host.services, HostServices)
    assert isinstance(host.journal.adapter, PublishedBundles)
    assert host.previews is host.services.previews
    assert host.previews.ttl == timedelta(seconds=600)
    assert host.previews.policy.policy_version == "solver-strict-v1"

    accepted = host.drafts.accepted("solver")
    rev = host.revision(accepted.revision_id)
    assert isinstance(rev, dict) and rev

    # Local mode health reports ready; production mode without runtime fails closed
    app_local = create_solver_app(root=tmp_path / "solver-local", mode="dev_trusted_local")
    with TestClient(app_local) as client:
        assert client.get("/api/v1/health").json()["ready"] is True
        assert app_local.state.host.previews.ttl == timedelta(seconds=600)

    app_prod = create_solver_app(
        root=tmp_path / "solver-prod",
        mode="production",
        runtime_binary="nonexistent-oci-runtime-for-test",
    )
    with TestClient(app_prod) as client:
        health = client.get("/api/v1/health").json()
        assert health["ready"] is False
