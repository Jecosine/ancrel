"""Single-node composition of the public kernel services and fenced task runtime."""

from collections.abc import Awaitable, Callable
from datetime import datetime
from pathlib import Path

from ancrel_rsi_evolution.ports import ModelProvider
from ancrel_rsi_kernel.agent import HostToolGateway
from ancrel_rsi_kernel.artifacts import LocalArtifactStore
from ancrel_rsi_kernel.commands import CommandHandler
from ancrel_rsi_kernel.drafts import DraftStore, revision
from ancrel_rsi_kernel.errors import (
    CapabilityUnauthorizedError,
    DeliveryUnknownError,
    HumanApprovalRequiredError,
    PreviewExpiredError,
    RevisionConflictError,
    UnverifiedReleaseBlockedError,
    WritebackConflictHeldError,
)
from ancrel_rsi_kernel.hitl import Decision, QuestionDecisionEngine
from ancrel_rsi_kernel.models import (
    ArtifactRef,
    CommandContext,
    Draft,
    ExternalRevert,
    InternalRollback,
    UnifiedDiffPayload,
    VerbSpec,
)
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.redaction import RedactionPolicy
from ancrel_rsi_kernel.storage import InvalidRequestError, KernelDatabase, RecordNotFoundError, one
from ancrel_rsi_kernel.writeback import WritebackJournal, WritebackReconciler
from ancrel_task_runtime.models import JsonObject
from ancrel_task_runtime.ports import RunContextProtocol
from ancrel_task_runtime.runner import TaskRunner
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore

from .adapters.commit import (
    TARGET,
    AbsentPreimage,
    PromptApprovalPolicy,
    WorkspaceFileCommitAdapter,
)
from .adapters.ontology import PromptOntologyAdapter, digest, initial_bundle
from .adapters.verbs import PromptDomainVerbs
from .commands import HUMAN
from .durable_tasks import EvaluationTasks
from .experiments import EXPERIMENTS, ExperimentService, experiment_command
from .live_experiments import LiveExperiments
from .offline_agent import OfflinePromptAgentExecutor
from .preview_kernel import SCOPE, required


def validate_input(schema: JsonObject, payload: JsonObject) -> None:
    # All input schemas registered by this host use object roots and required keys.
    keys = schema.get("required", [])
    if isinstance(keys, list) and any(isinstance(key, str) and key not in payload for key in keys):
        raise ValueError("Missing required argument")
    properties = schema.get("properties", {})
    if isinstance(properties, dict):
        for key, spec in properties.items():
            if (
                isinstance(spec, dict)
                and spec.get("type") == "object"
                and not isinstance(payload.get(key), dict)
            ):
                raise ValueError("Expected an object")


class DurableStudio:
    def __init__(
        self,
        root: Path,
        store: SQLiteTaskStore,
        commit: WorkspaceFileCommitAdapter,
        policy: PromptApprovalPolicy,
        agent: OfflinePromptAgentExecutor | None,
        clock: Callable[[], datetime],
        redaction: RedactionPolicy,
        before_execute: Callable[[RunContextProtocol], Awaitable[None]] | None,
        lease_seconds: int,
        poll_seconds: float,
        experiments: ExperimentService | None = None,
        model_provider: ModelProvider | None = None,
        sealed_dir: Path | None = None,
        judge_prefix: tuple[str, ...] = (),
    ) -> None:
        self.db = KernelDatabase(root / "kernel.sqlite3")
        self.store = store
        self.clock = clock
        self.codec = PromptOntologyAdapter()
        self.artifacts = LocalArtifactStore(root / "artifacts")
        self.drafts = DraftStore(self.db, self.artifacts, self.codec, root / "drafts")
        self.commit = commit
        self.policy = policy
        self.decisions = QuestionDecisionEngine(self.db, clock)
        self.journal = WritebackJournal(self.db, self.artifacts, commit, clock)
        self.previews = ReleasePreviewManager(self.journal, policy, ttl_seconds=300)
        self.reconciler = WritebackReconciler(self.journal)
        self.commands = CommandHandler(self.db, validate_input, redaction)
        self.gateway = HostToolGateway(self.commands, clock)
        self.tasks = EvaluationTasks(
            store,
            self.artifacts,
            self.gateway,
            agent or OfflinePromptAgentExecutor(self.db),
            clock,
            redaction,
            before_execute,
        )
        self.runner = TaskRunner(
            store,
            [self.tasks],
            lease_seconds=lease_seconds,
            poll_seconds=poll_seconds,
            recovery_seconds=min(1, lease_seconds / 3),
        )
        if experiments is None:
            live = LiveExperiments(
                root, store, self.revision_bundle, model_provider, sealed_dir, judge_prefix
            )
            self.runner.register(live)
            experiments = live
        self.experiments = experiments
        for name in (
            "health",
            "scope",
            "draft.open",
            "draft.show",
            "draft.patch",
            "draft.diff",
            "eval.run",
            "intervention.respond",
            "release.preview",
            "release.publish",
            "release.rollback",
            "release.status",
            *EXPERIMENTS,
        ):
            spec = VerbSpec(
                name=name,
                capability=name,
                input_schema={"type": "object"},
                human_only=name in HUMAN,
                idempotency_scope=SCOPE,
            )
            self.commands.register(spec, self._invoke)
        self.commands.register_plugin(PromptDomainVerbs())

    def startup(self) -> None:
        self.store.migrate()
        with self.db.transaction(write=True) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS prompt_previews (
                preview TEXT PRIMARY KEY, draft TEXT NOT NULL, material TEXT NOT NULL,
                previous TEXT, decision TEXT NOT NULL)""")
        try:
            self.drafts.accepted(SCOPE)
        except RecordNotFoundError:
            try:
                self.drafts.initialize(SCOPE, initial_bundle())
            except RevisionConflictError:
                self.drafts.accepted(SCOPE)
        self.reconciler.reconcile()
        self.store.recover_expired_leases(self.clock())

    async def dispatch(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if ctx.scope_id != SCOPE:
            # This host grants no capabilities outside its workspace. Audit the denial in dispatch.
            ctx = ctx.model_copy(update={"capabilities": []})
        try:
            return await self.commands.dispatch(command, ctx, body)
        except DeliveryUnknownError:
            if (
                command == "experiment.run"
                and ctx.idempotency_key
                and isinstance(self.experiments, LiveExperiments)
            ):
                return (await self.experiments.replay(ctx)).model_dump(mode="json")
            # After a crash the command reservation can remain pending even though
            # reconciliation settled the external write. Only replay a settled journal.
            if command in ("eval.run", "intervention.respond") and ctx.idempotency_key:
                return await self.tasks.replay(command, ctx, body)
            if command != "release.publish" or not ctx.idempotency_key:
                raise
            entry = self.journal.get(required(body, "preview_id"))
            if entry.state == "CONFLICT_HELD":
                raise WritebackConflictHeldError("Writeback needs human review") from None
            if entry.state not in ("COMMITTED", "RECONCILED"):
                raise
            return await self.commands.dispatch(
                command, ctx.model_copy(update={"idempotency_key": None}), body
            )

    def snapshot(self, draft_id: str) -> tuple[Draft, bytes]:
        draft = self.drafts.get(draft_id)
        if draft.scope_id != SCOPE:
            raise CapabilityUnauthorizedError("Draft outside the bound scope")
        material = self.drafts.material(draft_id)
        if digest(material) != draft.content_sha256:
            raise RevisionConflictError("Draft changed while being read")
        return draft, material

    def revision_bundle(self, revision_id: str) -> JsonObject:
        with self.db.transaction() as db:
            base = revision(db, revision_id)
        if base.scope_id != SCOPE:
            raise CapabilityUnauthorizedError("Revision outside the bound scope")
        return self.codec.deserialize(self.artifacts.read(base.artifact))

    def diff(self, draft: Draft, material: bytes) -> UnifiedDiffPayload:
        with self.db.transaction() as db:
            base = revision(db, draft.base_revision)
        return self.codec.compute_diff(
            self.codec.deserialize(self.artifacts.read(base.artifact)),
            self.codec.deserialize(material),
        )

    async def _invoke(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        try:
            return await self._route(command, ctx, body)
        except ValueError as exc:
            raise InvalidRequestError(str(exc)) from exc

    async def _route(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if command in EXPERIMENTS:
            return await experiment_command(
                self.experiments,
                command,
                ctx,
                body,
                lambda: self.drafts.accepted(ctx.scope_id).revision_id,
            )
        if command == "health":
            return {
                "status": "ok",
                "profile": "single-node-durable",
                "api_version": "1",
                "sandbox": self.tasks.sandbox.declared_capabilities().model_dump(),
            }
        if command == "scope":
            return {
                "scopes": [
                    {
                        "scope_id": SCOPE,
                        "accepted_revision": self.drafts.accepted(SCOPE).revision_id,
                    }
                ]
            }
        if command == "draft.open":
            draft = self.drafts.open(SCOPE, self.drafts.accepted(SCOPE).revision_id)
            return {
                **draft.model_dump(),
                "bundle": self.codec.deserialize(self.drafts.material(draft.draft_id)),
            }
        if command == "intervention.respond":
            return await self.tasks.respond(ctx, body)
        if command == "release.publish":
            return self.publish(ctx, body)
        if command == "release.rollback":
            return self.rollback(ctx, body)
        if command == "release.status":
            return self.journal.get(required(body, "preview_id")).model_dump(mode="json")
        draft, material = self.snapshot(required(body, "draft_id"))
        bundle = self.codec.deserialize(material)
        if command == "draft.show":
            return {**draft.model_dump(), "bundle": bundle}
        if command == "draft.diff":
            return self.diff(draft, material).model_dump()
        if command == "draft.patch":
            revision_number = body.get("expected_draft_revision")
            if type(revision_number) is not int:
                raise InvalidRequestError("Expected expected_draft_revision")
            if not ctx.base_revision:
                raise InvalidRequestError("Expected base_revision")
            if draft.draft_revision != revision_number:
                raise RevisionConflictError(
                    "Draft revision changed",
                    details={
                        "expected_revision": revision_number,
                        "actual_revision": draft.draft_revision,
                    },
                )
            if self.drafts.accepted(SCOPE).revision_id != ctx.base_revision:
                raise RevisionConflictError("Accepted revision changed")
            candidate = body.get("bundle")
            if "patch" in body:
                if candidate is not None:
                    raise InvalidRequestError("Supply either a bundle or a patch")
                candidate = self.codec.apply_patch(
                    bundle, UnifiedDiffPayload.model_validate(body["patch"])
                )
            if not isinstance(candidate, dict):
                raise InvalidRequestError("Expected a prompt bundle")
            updated, _ = self.drafts.update(
                draft.draft_id,
                candidate,
                base_revision=ctx.base_revision,
                expected_draft_revision=revision_number,
            )
            return {**updated.model_dump(), "bundle": candidate}
        if command == "eval.run":
            return await self.tasks.submit(ctx, draft, material, body)
        if command == "release.preview":
            return self.preview(draft, material, body)
        raise InvalidRequestError("Unknown command")

    def preview(self, draft: Draft, material: bytes, body: JsonObject) -> JsonObject:
        ttl = body.get("ttl_seconds", 300)
        if type(ttl) is not int or not 1 <= ttl <= 3600:
            raise InvalidRequestError("Expected ttl_seconds between 1 and 3600")
        evaluation = self.tasks.evidence(required(body, "eval_run_id"))
        previous = self.commit.read(TARGET)
        patch = self.diff(draft, material)
        manager = ReleasePreviewManager(self.journal, self.policy, ttl_seconds=ttl)
        p = manager.create(
            scope_id=SCOPE,
            base_revision=draft.base_revision,
            material=material,
            evaluation=evaluation,
            diff=patch,
            target_uri=TARGET,
        )
        if p.target_pre_sha256 != digest(previous or b""):
            raise RevisionConflictError("Target changed during preview")
        decision = self.decisions.open(
            kind="publish_approval",
            target=p.preview_id,
            revision=p.material_sha256,
            actor="reviewer",
            prompt="Publish the reviewed support summary?",
            deadline=p.expires_at,
        )
        with self.db.transaction(write=True) as db:
            db.execute(
                "INSERT INTO prompt_previews VALUES (?,?,?,?,?)",
                (
                    p.preview_id,
                    draft.model_dump_json(),
                    self.artifacts.put(material).model_dump_json(),
                    self.artifacts.put(previous).model_dump_json()
                    if previous is not None
                    else None,
                    decision.decision_id,
                ),
            )
        return {
            **p.model_dump(mode="json"),
            "patch": patch.model_dump(),
            "decision_id": decision.decision_id,
        }

    def publish(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        preview_id = required(body, "preview_id")
        preview = self.previews.get(preview_id)
        with self.db.transaction() as db:
            row = one(db, "SELECT * FROM prompt_previews WHERE preview=?", preview_id)
            decision = Decision.model_validate_json(
                one(db, "SELECT record FROM decisions WHERE id=?", row["decision"])["record"]
            )
            settled = db.execute(
                "SELECT receipt FROM journals WHERE preview=?", (preview_id,)
            ).fetchone()
        reason = required(body, "reason")
        ack = body.get("ack_unverified", False)
        if type(ack) is not bool:
            raise InvalidRequestError("Expected boolean ack_unverified")
        material = self.artifacts.read(ArtifactRef.model_validate_json(row["material"]))
        if not settled:
            if self.clock() >= preview.expires_at:
                raise PreviewExpiredError("Create a fresh preview")
            pinned = Draft.model_validate_json(row["draft"])
            if self.drafts.get(pinned.draft_id) != pinned:
                raise RevisionConflictError("Previewed draft changed")
            eligible = self.policy.check_release(
                preview, self.tasks.evidence(preview.eval_run_id), ack
            )
            if not eligible.allowed:
                raise UnverifiedReleaseBlockedError(eligible.reason)
            if decision.status == "pending":
                decision = self.decisions.respond(
                    decision.decision_id,
                    kind="publish_approval",
                    target=preview_id,
                    revision=preview.material_sha256,
                    actor=ctx.actor,
                    answer=True,
                )
            if (
                decision.actor != ctx.actor
                or decision.status != "answered"
                or decision.answer is not True
            ):
                raise HumanApprovalRequiredError(
                    "The preview requires a positive reviewer decision"
                )
        bound = ctx.model_copy(update={"base_revision": ctx.base_revision or preview.base_revision})
        release = self.previews.submit(
            preview_id, material=material, ctx=bound, reason=reason, ack_unverified=ack
        )
        return {
            **release.model_dump(),
            "approval": self.journal.approval(preview_id).model_dump(mode="json"),
        }

    def rollback(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if body.get("kind") == "internal_rollback":
            req = InternalRollback.model_validate({**body, "actor": ctx.actor})
            rev = self.journal.rollback_internal(req, ctx)
            return {
                "kind": req.kind,
                "accepted_revision": rev.revision_id,
                "restored_sha256": rev.artifact.sha256,
            }
        revert = ExternalRevert.model_validate({**body, "actor": ctx.actor})
        with self.db.transaction() as db:
            row = one(
                db,
                """SELECT p.previous FROM prompt_previews p JOIN journals j
                ON j.preview=p.preview WHERE json_extract(j.receipt,'$.release_id')=?""",
                revert.release_id,
            )
        previous = (
            self.artifacts.read(ArtifactRef.model_validate_json(row["previous"]))
            if row["previous"]
            else AbsentPreimage()
        )
        result = self.journal.revert_external(revert, previous, ctx)
        return {"kind": revert.kind, **result.model_dump()}
