"""Ports used by the HTTP composition root and in-process scoped command dispatcher."""

import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from ancrel_rsi_kernel.errors import (
    CapabilityUnauthorizedError,
    HumanApprovalRequiredError,
    RevisionConflictError,
    SandboxCapabilityUnavailableError,
)
from ancrel_rsi_kernel.models import CommandContext, Draft
from ancrel_rsi_kernel.ports.runtime import SessionBinding
from ancrel_rsi_kernel.ports.sandbox import SandboxCapability, SandboxExecutionSpec, SandboxResult
from ancrel_task_runtime.errors import IdempotencyMismatchError
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    JsonObject,
    OpenInterventionRequest,
    RespondInterventionRequest,
    RunLease,
    TaskReceipt,
    TransitionCommand,
)
from ancrel_task_runtime.ports import EventLog, EventNotifier, TaskStore
from pydantic import TypeAdapter

from .adapters.evidence import Profile, PromptEvidenceEvaluator
from .adapters.ontology import canonical, digest
from .adapters.verbs import PromptDomainVerbs
from .experiments import EXPERIMENTS, ExperimentService, experiment_command
from .offline_agent import OfflinePromptAgentExecutor
from .preview_kernel import SCOPE, PreviewKernel, required
from .preview_runtime import uid

HUMAN = ["intervention.respond", "release.publish", "release.rollback"]
EVIDENCE_PROFILE = TypeAdapter(Profile)


class CommandHandler(Protocol):
    async def dispatch(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject: ...


class OfflineSandbox:
    def declared_capabilities(self) -> SandboxCapability:
        return SandboxCapability(
            os_isolation=False,
            network_policy="unrestricted",
            max_memory_mb=None,
            max_cpu_seconds=None,
            max_output_bytes=None,
            max_concurrency=1,
        )

    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        raise SandboxCapabilityUnavailableError("The offline renderer has no process launcher")


@dataclass
class PendingEvaluation:
    lease: RunLease
    draft: Draft
    session_id: str
    profile: Profile
    trace_id: str


class PromptCommands:
    def __init__(
        self,
        store: TaskStore,
        log: EventLog,
        notifier: EventNotifier,
        kernel: PreviewKernel,
        agent: OfflinePromptAgentExecutor,
        experiments: ExperimentService | None = None,
    ) -> None:
        self.store = store
        self.log = log
        self.notifier = notifier
        self.kernel = kernel
        self.agent = agent
        self.experiments = experiments
        self.verbs = PromptDomainVerbs()
        self.sandbox = OfflineSandbox()
        self.pending: dict[str, PendingEvaluation] = {}
        self.cache: dict[tuple[str, str, str], tuple[str, JsonObject]] = {}
        self.lock = asyncio.Lock()

    async def dispatch(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if command in HUMAN and ("human" not in ctx.capabilities or ctx.actor != "reviewer"):
            raise HumanApprovalRequiredError("Command requires a human actor")
        if ctx.scope_id != SCOPE or command not in ctx.capabilities:
            raise CapabilityUnauthorizedError("Command outside the bound capabilities")
        if ctx.task_id and body.get("task_id") != ctx.task_id:
            raise CapabilityUnauthorizedError("Command outside the bound task")
        if ctx.draft_id and body.get("draft_id") != ctx.draft_id:
            raise CapabilityUnauthorizedError("Command outside the bound draft")
        async with self.lock:
            key = (ctx.scope_id, command, ctx.idempotency_key or "")
            fingerprint = digest(canonical([ctx.actor, body]))
            if ctx.idempotency_key and key in self.cache:
                stored, response = self.cache[key]
                if stored != fingerprint:
                    raise IdempotencyMismatchError(
                        "Key already binds a different request.",
                        details={"stored_digest": stored, "request_digest": fingerprint},
                    )
                return response
            result = await self._invoke(command, ctx, body)
            if ctx.idempotency_key:
                self.cache[key] = (fingerprint, result)
            return result

    async def _invoke(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if command in EXPERIMENTS:
            return await experiment_command(
                self.experiments, command, ctx, body, lambda: self.kernel.accepted
            )
        if command == "health":
            return {
                "status": "ok",
                "profile": "volatile",
                "api_version": "1",
                "sandbox": self.sandbox.declared_capabilities().model_dump(),
            }
        if command == "scope":
            return {"scopes": [{"scope_id": SCOPE, "accepted_revision": self.kernel.accepted}]}
        if command == "draft.open":
            return self.kernel.open_draft()
        if command == "release.publish":
            return self.kernel.publish(ctx, body)
        if command == "release.rollback":
            return self.kernel.rollback(ctx, body)
        if command == "intervention.respond":
            return await self._respond(ctx, body)
        if command.startswith("prompt."):
            return await self.verbs.handle(command, ctx, body)
        draft = self.kernel.drafts[required(body, "draft_id")]
        if command == "draft.show":
            return self.kernel.show_draft(draft)
        if command == "draft.diff":
            return self.kernel.diff(draft)
        if command == "draft.patch":
            return self.kernel.patch(draft, body)
        if command == "release.preview":
            return self.kernel.preview(draft, body)
        if command == "eval.run":
            return await self._evaluate(ctx, draft, body)
        raise ValueError("Unknown command")

    async def _evaluate(self, ctx: CommandContext, draft: Draft, body: JsonObject) -> JsonObject:
        profile = EVIDENCE_PROFILE.validate_python(body.get("profile", "verified"))
        ask = body.get("ask", False)
        if type(ask) is not bool:
            raise ValueError("Expected boolean ask")
        req = CreateTaskRequest(
            scope_id=ctx.scope_id,
            task_type="prompt.evaluate",
            created_by=ctx.actor,
            trace_id=ctx.trace_id,
            payload={**body, "candidate_digest": draft.content_sha256},
        )
        receipt = self.store.create_task(
            req,
            IdempotencyContext(
                scope_id=ctx.scope_id,
                endpoint="eval.run",
                idempotency_key=ctx.idempotency_key,
                request_digest=digest(canonical(req.payload)),
            )
            if ctx.idempotency_key
            else None,
        )
        run = self.store.claim_next_run("offline", 3600, ["prompt.evaluate"])
        if not run or run.task_id != receipt.task_id:
            raise RevisionConflictError("Preview runner could not claim the evaluation")
        lease = RunLease(
            task_id=run.task_id, run_id=run.run_id, fence=run.fence, lease_owner="offline"
        )
        session = await self.agent.start_session(
            SessionBinding(
                task_id=run.task_id, draft_id=draft.draft_id, actor=ctx.actor, scope_id=ctx.scope_id
            )
        )
        pending = PendingEvaluation(lease, draft, session, profile, ctx.trace_id)
        if ask:
            await self.agent.deliver(session, "ask", "question")
            question = self.store.open_intervention(
                OpenInterventionRequest(
                    **lease.model_dump(),
                    kind="question",
                    target_revision=draft.content_sha256,
                    prompt="Evaluate this pinned support summary? Reply continue.",
                    response_schema={"enum": ["continue"]},
                    deadline_at=datetime.now(UTC) + timedelta(minutes=10),
                    correlation_id=ctx.trace_id,
                )
            )
            self.pending[question.intervention_id] = pending
            await self.notifier.publish(
                run.task_id, self.log.get_task_head(run.task_id).last_event_seq
            )
            waiting = receipt.model_copy(update={"run_id": run.run_id, "state": "waiting_input"})
            return {**question.model_dump(mode="json"), "receipt": waiting.model_dump(mode="json")}
        return await self._finish(pending, ctx.idempotency_key)

    async def _respond(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        question_id = required(body, "intervention_id")
        pending = self.pending[question_id]
        answer = required(body, "response")
        if answer != "continue":
            raise ValueError("Expected continue")
        self.store.respond_intervention(
            RespondInterventionRequest(
                intervention_id=question_id,
                target_revision=required(body, "target_revision"),
                actor=ctx.actor,
                response=answer,
                correlation_id=ctx.trace_id,
                idempotency=IdempotencyContext(
                    scope_id=ctx.scope_id,
                    endpoint="intervention.respond",
                    idempotency_key=ctx.idempotency_key or uid("response"),
                    request_digest=digest(canonical(body)),
                ),
            )
        )
        await self.agent.deliver(pending.session_id, "answer", answer)
        result = await self._finish(pending, ctx.idempotency_key)
        del self.pending[question_id]
        return result

    async def _finish(self, pending: PendingEvaluation, key: str | None) -> JsonObject:
        kernel = self.kernel
        draft = pending.draft
        bundle = kernel.materials[draft.content_sha256]
        candidate = await self.agent.propose(pending.session_id, "candidate", bundle)
        evaluator = PromptEvidenceEvaluator(kernel.materials.__getitem__, pending.profile)
        context = evaluator.freeze_inputs(
            evaluator.select_suites(SCOPE, draft.draft_id), draft.content_sha256
        )
        evaluation = await evaluator.evaluate(context, self.sandbox)
        event = self.store.append_event_and_transition(
            TransitionCommand(
                **pending.lease.model_dump(),
                correlation_id=pending.trace_id,
                type="terminal",
                status="succeeded",
                payload={
                    "status": "succeeded",
                    "eval_run_id": evaluation.eval_run_id,
                    "verdict": evaluation.verdict,
                },
            )
        )
        kernel.evals[evaluation.eval_run_id] = evaluation
        await self.notifier.publish(pending.lease.task_id, event.seq)
        receipt = TaskReceipt(
            task_id=pending.lease.task_id,
            scope_id=SCOPE,
            run_id=pending.lease.run_id,
            state="succeeded",
            idempotency_key=key,
            result_digest=digest(canonical(evaluation.model_dump())),
        )
        return {
            "evaluation": evaluation.model_dump(),
            "receipt": receipt.model_dump(),
            "suggested_bundle": candidate,
        }
