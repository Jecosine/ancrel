"""Shared host wiring for single-node Ancrel hosts (no FastAPI or evolution imports)."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Sequence
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from ancrel_rsi_kernel.artifacts import LocalArtifactStore
from ancrel_rsi_kernel.commands import CommandHandler, Handler, Validator
from ancrel_rsi_kernel.drafts import DraftStore, revision
from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError, RevisionConflictError
from ancrel_rsi_kernel.models import Draft, VerbSpec
from ancrel_rsi_kernel.ports import ApprovalPolicy, CommitAdapter, OntologyAdapter
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.redaction import RedactionPolicy
from ancrel_rsi_kernel.storage import KernelDatabase, digest
from ancrel_rsi_kernel.writeback import WritebackJournal, WritebackReconciler
from ancrel_task_runtime.models import JsonObject
from ancrel_task_runtime.ports import TaskExecutor
from ancrel_task_runtime.runner import TaskRunner
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore


def _utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class HostServices:
    """Common kernel storage, draft, preview, journal, reconciler, and command services."""

    root: Path
    scope: str
    db: KernelDatabase
    artifacts: LocalArtifactStore
    ontology: OntologyAdapter
    drafts: DraftStore
    commit: CommitAdapter
    journal: WritebackJournal
    previews: ReleasePreviewManager
    reconciler: WritebackReconciler
    commands: CommandHandler
    clock: Callable[[], datetime]
    initializer: Callable[[HostServices], None] | None = None

    @classmethod
    def open(
        cls,
        *,
        root: Path,
        scope: str,
        ontology: OntologyAdapter,
        commit_factory: Callable[[KernelDatabase], CommitAdapter],
        approval_policy: ApprovalPolicy | None = None,
        tier_order: tuple[str, ...] | None = None,
        ttl_seconds: int = 300,
        clock: Callable[[], datetime] = _utcnow,
        redaction: RedactionPolicy | None = None,
        validator: Validator,
        initializer: Callable[[HostServices], None] | None = None,
        initialize_on_open: bool = True,
    ) -> HostServices:
        root.mkdir(parents=True, exist_ok=True)
        db = KernelDatabase(root / "kernel.sqlite3")
        artifacts = LocalArtifactStore(root / "artifacts")
        drafts = DraftStore(db, artifacts, ontology, root / "drafts")
        commit = commit_factory(db)
        journal = WritebackJournal(db, artifacts, commit, clock)
        previews = ReleasePreviewManager(
            journal,
            approval_policy,
            ttl_seconds=ttl_seconds,
            tier_order=tier_order,
        )
        reconciler = WritebackReconciler(journal)
        commands = CommandHandler(db, validator, redaction)
        svc = cls(
            root=root,
            scope=scope,
            db=db,
            artifacts=artifacts,
            ontology=ontology,
            drafts=drafts,
            commit=commit,
            journal=journal,
            previews=previews,
            reconciler=reconciler,
            commands=commands,
            clock=clock,
            initializer=initializer,
        )
        if initialize_on_open and initializer is not None:
            initializer(svc)
        return svc

    def startup(self) -> None:
        if self.initializer is not None:
            self.initializer(self)
        self.reconciler.reconcile()

    def revision_bundle(self, revision_id: str) -> JsonObject:
        with self.db.transaction() as db:
            base = revision(db, revision_id)
        if base.scope_id != self.scope:
            raise CapabilityUnauthorizedError("Revision outside the bound scope")
        return self.ontology.deserialize(self.artifacts.read(base.artifact))

    def snapshot(self, draft_id: str) -> tuple[Draft, bytes]:
        draft = self.drafts.get(draft_id)
        if draft.scope_id != self.scope:
            raise CapabilityUnauthorizedError("Draft outside the bound scope")
        material = self.drafts.material(draft_id)
        if digest(material) != draft.content_sha256:
            raise RevisionConflictError("Draft changed while being read")
        return draft, material


class WorkerHost:
    """Owns or wraps a SQLiteTaskStore + TaskRunner with clean startup/shutdown lifecycle."""

    def __init__(
        self,
        store: SQLiteTaskStore,
        *,
        owns_store: bool = False,
        executors: Sequence[TaskExecutor] = (),
        clock: Callable[[], datetime] = _utcnow,
        lease_seconds: int = 30,
        poll_seconds: float = 0.2,
        recovery_seconds: float | None = None,
        commands: CommandHandler | None = None,
        reconciler: WritebackReconciler | None = None,
        startup_hooks: Sequence[Callable[[], None]] = (),
    ) -> None:
        self.store = store
        self._owns_store = owns_store
        self.clock = clock
        self.commands = commands
        self.reconciler = reconciler
        self._startup_hooks = list(startup_hooks)
        rec_sec = recovery_seconds if recovery_seconds is not None else min(1.0, lease_seconds / 3)
        self.runner = TaskRunner(
            store,
            list(executors),
            lease_seconds=lease_seconds,
            poll_seconds=poll_seconds,
            recovery_seconds=rec_sec,
        )
        self._stop_event: asyncio.Event | None = None
        self._serve_task: asyncio.Task[None] | None = None

    def register_executor(self, executor: TaskExecutor) -> None:
        self.runner.register(executor)

    def register_verbs(self, specs: Sequence[VerbSpec], handler: Handler) -> None:
        if self.commands is None:
            raise ValueError("WorkerHost has no CommandHandler configured")
        for spec in specs:
            self.commands.register(spec, handler)

    def add_startup_hook(self, hook: Callable[[], None]) -> None:
        self._startup_hooks.append(hook)

    def startup(self) -> None:
        self.store.migrate()
        for hook in self._startup_hooks:
            hook()
        if self.reconciler is not None:
            self.reconciler.reconcile()
        self.store.recover_expired_leases(self.clock())

    async def start(self) -> None:
        self.startup()
        stop = asyncio.Event()
        self._stop_event = stop
        self._serve_task = asyncio.create_task(self.runner.serve_forever(stop))

    async def stop(self) -> None:
        if self._stop_event is not None:
            self._stop_event.set()
        if self._serve_task is not None:
            with suppress(asyncio.CancelledError):
                await self._serve_task
            self._serve_task = None
            self._stop_event = None

    def close(self) -> None:
        if self._owns_store:
            close_fn = getattr(self.store, "close", None)
            if callable(close_fn):
                close_fn()
