"""Immutable evaluation inputs and fenced execution on the single-node task runner."""

import asyncio
import sys
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta

from ancrel_rsi_kernel.agent import HostToolGateway, send_turn_reconciled
from ancrel_rsi_kernel.artifacts import LocalArtifactStore
from ancrel_rsi_kernel.errors import DeliveryUnknownError, SandboxCapabilityUnavailableError
from ancrel_rsi_kernel.evaluation import EvalGate
from ancrel_rsi_kernel.models import (
    ArtifactRef,
    CommandContext,
    Draft,
    EvaluationRun,
    FrozenEvalContext,
)
from ancrel_rsi_kernel.ports import SandboxRunner
from ancrel_rsi_kernel.ports.runtime import SessionBinding
from ancrel_rsi_kernel.ports.sandbox import SandboxCapability, SandboxExecutionSpec
from ancrel_rsi_kernel.redaction import RedactedDeltaStream, RedactionPolicy
from ancrel_rsi_kernel.sandbox import SubprocessSandboxRunner
from ancrel_rsi_kernel.storage import InvalidRequestError
from ancrel_task_runtime.errors import TaskRuntimeError
from ancrel_task_runtime.models import (
    CreateTaskRequest,
    IdempotencyContext,
    JsonObject,
    OpenInterventionRequest,
    RespondInterventionRequest,
    RunOutcome,
    TaskReceipt,
)
from ancrel_task_runtime.ports import RunContextProtocol
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from pydantic import TypeAdapter

from .adapters.evidence import Profile, PromptEvidenceEvaluator
from .adapters.ontology import PromptOntologyAdapter, canonical, digest
from .offline_agent import OfflinePromptAgentExecutor
from .preview_kernel import SCOPE, required


class SandboxedEvaluation:
    def __init__(self, path: str, profile: Profile, requirements: SandboxCapability) -> None:
        self.path = path
        self.profile = profile
        self.requirements = requirements

    async def evaluate(self, ctx: FrozenEvalContext, sandbox: SandboxRunner) -> EvaluationRun:
        result = await sandbox.run(
            SandboxExecutionSpec(
                argv=[
                    sys.executable,
                    "-I",
                    "-m",
                    "ancrel_rsi_studio_template.evaluate_worker",
                    self.path,
                    self.profile,
                    ctx.model_dump_json(),
                ],
                requirements=self.requirements,
                timeout_seconds=20,
            )
        )
        if result.exit_code:
            raise TaskRuntimeError("Offline evaluator failed within its execution limits")
        return EvaluationRun.model_validate_json(result.stdout)


class EvaluationTasks:
    task_type = "prompt.evaluate"

    def __init__(
        self,
        store: SQLiteTaskStore,
        artifacts: LocalArtifactStore,
        gateway: HostToolGateway,
        agent: OfflinePromptAgentExecutor,
        clock: Callable[[], datetime],
        redaction: RedactionPolicy,
        before_execute: Callable[[RunContextProtocol], Awaitable[None]] | None,
    ) -> None:
        self.store = store
        self.artifacts = artifacts
        self.gateway = gateway
        self.agent = agent
        self.clock = clock
        self.redaction = redaction
        self.before_execute = before_execute
        self.sandbox = SubprocessSandboxRunner()

    def requirements(self, body: JsonObject) -> SandboxCapability:
        caps = self.sandbox.declared_capabilities()
        request = body.get("sandbox", {})
        if not isinstance(request, dict):
            raise InvalidRequestError("Expected sandbox capability requirements")
        req = SandboxCapability.model_validate(caps.model_dump() | request)
        if (
            req.os_isolation
            or req.network_policy == "deny"
            or req.max_memory_mb is not None
            or req.max_cpu_seconds is not None
            or req.max_concurrency < caps.max_concurrency
        ):
            raise SandboxCapabilityUnavailableError("Requested sandbox limits are unavailable")
        return req

    async def submit(
        self, ctx: CommandContext, draft: Draft, material: bytes, body: JsonObject
    ) -> JsonObject:
        profile = TypeAdapter(Profile).validate_python(body.get("profile", "verified"))
        ask, wait = body.get("ask", False), body.get("wait", True)
        if type(ask) is not bool or type(wait) is not bool:
            raise InvalidRequestError("Expected boolean ask and wait")
        req = self.requirements(body)
        idem = self.idempotency(ctx, body, "eval.run") if ctx.idempotency_key else None
        ref = self.artifacts.put(material)
        payload: JsonObject = {
            "draft_id": draft.draft_id,
            "artifact": ref.model_dump(),
            "ask": ask,
            "profile": profile,
            "sandbox": req.model_dump(),
        }
        receipt = self.store.create_task(
            CreateTaskRequest(
                scope_id=SCOPE,
                task_type=self.task_type,
                created_by=ctx.actor,
                trace_id=ctx.trace_id,
                payload=payload,
            ),
            idem,
        )
        if not wait:
            return {
                "receipt": receipt.model_copy(
                    update={"idempotency_key": ctx.idempotency_key}
                ).model_dump()
            }
        return await self.result(receipt.task_id, ctx.idempotency_key)

    @staticmethod
    def idempotency(ctx: CommandContext, body: JsonObject, command: str) -> IdempotencyContext:
        return IdempotencyContext(
            scope_id=ctx.scope_id,
            endpoint=command,
            idempotency_key=ctx.idempotency_key or ctx.command_id,
            request_digest=digest(canonical([ctx.actor, ctx.base_revision, body])),
        )

    async def replay(self, command: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        record = self.store.get_receipt(self.idempotency(ctx, body, command))
        if record is None:
            raise DeliveryUnknownError("Task operation has no committed receipt")
        if command == "eval.run" and body.get("wait", True) is False:
            return {"receipt": record.response_body}
        return await self.result(required(record.response_body, "task_id"), ctx.idempotency_key)

    def has_answer(self, task_id: str) -> bool:
        cursor = 0
        while page := self.store.list_events(task_id, cursor):
            if any(
                e.type == "intervention_resolved" and e.payload.get("status") == "answered"
                for e in page
            ):
                return True
            cursor = page[-1].seq
        return False

    async def execute(self, ctx: RunContextProtocol) -> RunOutcome:
        if self.before_execute:
            await self.before_execute(ctx)
        ctx.assert_fence()
        lease = ctx.lease
        task = self.store.get_task_head(lease.task_id)
        ref = ArtifactRef.model_validate(ctx.payload["artifact"])
        bundle = PromptOntologyAdapter().deserialize(self.artifacts.read(ref))
        draft = required(ctx.payload, "draft_id")
        profile = TypeAdapter(Profile).validate_python(ctx.payload["profile"])
        binding = SessionBinding(
            scope_id=task.scope_id, actor=task.created_by, draft_id=draft, task_id=task.task_id
        )
        session = await self.agent.start_session(binding)

        async def turn(operation: str, prompt: str) -> None:
            if (
                await send_turn_reconciled(self.agent, session, operation, prompt, lambda _: False)
                != "delivered"
            ):
                raise DeliveryUnknownError("Offline turn was not delivered")

        if ctx.payload["ask"]:
            answered = self.has_answer(task.task_id)
            await turn("question", "question")
            if not answered:
                self.store.open_intervention(
                    OpenInterventionRequest(
                        **lease.model_dump(),
                        kind="question",
                        target_revision=ref.sha256,
                        prompt="Evaluate this pinned support summary? Reply continue.",
                        response_schema={"enum": ["continue"]},
                        deadline_at=self.clock() + timedelta(minutes=10),
                        correlation_id=task.trace_id,
                    )
                )
                return RunOutcome(status="waiting_input", payload={})
            await turn("answer", "continue")
        await turn("candidate", PromptOntologyAdapter().serialize(bundle).decode())
        ctx.check_cancelled()
        candidate = self.agent.sessions[session].candidate
        if candidate is None:
            raise InvalidRequestError("Agent returned no candidate")
        token = self.gateway.issue_token(
            session, binding, ["prompt.lint_variables"], self.clock() + timedelta(minutes=1)
        )
        lint = await self.gateway.invoke(
            session, token, task.task_id + "-lint", "prompt.lint_variables", {"bundle": candidate}
        )
        if lint["violations"]:
            raise InvalidRequestError("Agent produced invalid variable references")
        stream = RedactedDeltaStream(ctx, self.redaction)
        template = str(bundle["system.md"])
        midpoint = len(template) // 2
        stream.feed(template[:midpoint])
        stream.feed(template[midpoint:])
        stream.finish()
        evidence = PromptEvidenceEvaluator(lambda _: bundle, profile)
        evaluator = SandboxedEvaluation(
            str(self.artifacts.root / ref.relative_uri),
            profile,
            SandboxCapability.model_validate(ctx.payload["sandbox"]),
        )
        run = await EvalGate.evaluate(SCOPE, draft, ref.sha256, evidence, evaluator, self.sandbox)
        # The terminal event is the only published evaluation. A stale worker cannot commit one.
        evaluation = run.model_copy(update={"eval_run_id": task.task_id})
        return RunOutcome(
            status="succeeded",
            payload={
                "evaluation": evaluation.model_dump(),
                "suggested_bundle": candidate,
                "verdict": evaluation.verdict,
            },
        )

    async def respond(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        intervention = self.store.get_intervention(required(body, "intervention_id"))
        if required(body, "response") != "continue":
            raise InvalidRequestError("Expected continue")
        self.store.respond_intervention(
            RespondInterventionRequest(
                intervention_id=intervention.intervention_id,
                target_revision=required(body, "target_revision"),
                actor=ctx.actor,
                response="continue",
                correlation_id=ctx.trace_id,
                idempotency=self.idempotency(ctx, body, "intervention.respond"),
            )
        )
        return await self.result(intervention.task_id, ctx.idempotency_key)

    def evidence(self, task_id: str) -> EvaluationRun:
        head = self.store.get_task_head(task_id)
        if head.scope_id != SCOPE or head.status != "succeeded" or head.task_type != self.task_type:
            raise InvalidRequestError("Expected a completed evaluation")
        event = self.store.list_events(task_id, head.last_event_seq - 1, 1)[0]
        return EvaluationRun.model_validate(event.payload["evaluation"])

    async def result(self, task_id: str, key: str | None) -> JsonObject:
        while True:
            head = self.store.get_task_head(task_id)
            if head.status in ("waiting_input", "succeeded", "failed", "cancelled"):
                event = self.store.list_events(task_id, head.last_event_seq - 1, 1)[0]
                if head.status in ("failed", "cancelled"):
                    raise TaskRuntimeError(
                        "Evaluation did not complete", details={"task_id": task_id}
                    )
                receipt = TaskReceipt(
                    scope_id=SCOPE,
                    task_id=task_id,
                    run_id=event.run_id,
                    state=head.status,
                    idempotency_key=key,
                    result_digest=digest(canonical(event.payload))
                    if event.type == "terminal"
                    else None,
                )
                if event.type == "terminal":
                    return {**event.payload, "receipt": receipt.model_dump()}
                if event.type == "intervention_opened":
                    question = self.store.get_intervention(
                        required(event.payload, "intervention_id")
                    )
                    return {**question.model_dump(mode="json"), "receipt": receipt.model_dump()}
            await asyncio.sleep(0.02)
