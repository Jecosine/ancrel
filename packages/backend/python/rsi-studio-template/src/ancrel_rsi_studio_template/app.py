"""Loopback HTTP host and same-process MCP bridge for the prompt adapters."""

import asyncio
import os
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from ancrel_rsi_evolution.ports import ModelProvider
from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_kernel.redaction import RedactionPolicy
from ancrel_rsi_kernel.storage import now
from ancrel_task_runtime.errors import TaskRuntimeError
from ancrel_task_runtime.models import JsonObject
from ancrel_task_runtime.ports import EventLog, EventNotifier, RunContextProtocol, TaskStore
from ancrel_task_runtime.redaction import SecretRedactor
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from ancrel_task_runtime.sse import stream_task_events
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse

from . import __version__
from .adapters.commit import PromptApprovalPolicy, WorkspaceFileCommitAdapter
from .adapters.ontology import canonical
from .adapters.verbs import PromptDomainVerbs
from .clock import Clock, utc_clock
from .commands import HUMAN, CommandHandler, PromptCommands
from .durable import DurableStudio
from .experiments import EXPERIMENTS, ExperimentService
from .live_experiments import LiveExperiments
from .offline_agent import OfflinePromptAgentExecutor
from .preview_kernel import SCOPE, PreviewKernel
from .preview_runtime import PreviewRuntime, uid
from .provider_registry import Registry

PREFIX = "/api/v1"
DOMAIN = [v.name for v in PromptDomainVerbs().describe_verbs()]
AGENT = [
    "health",
    "scope",
    "draft.open",
    "draft.show",
    "draft.patch",
    "draft.diff",
    "eval.run",
    "release.preview",
    "release.status",
    *DOMAIN,
    *EXPERIMENTS,
]


class ScopedMCP:
    """Construct in the trusted host with a server-issued scope and capability binding."""

    def __init__(self, handler: CommandHandler, binding: CommandContext) -> None:
        self.handler = handler
        self.binding = binding.model_copy(
            update={"capabilities": [name for name in binding.capabilities if name in AGENT]}
        )

    async def dispatch(self, message: JsonObject) -> JsonObject:
        """Dispatch an embedded MCP tools/list or tools/call JSON-RPC request."""
        request_id = message.get("id")
        response: JsonObject = {"jsonrpc": "2.0", "id": request_id}
        if message.get("jsonrpc") != "2.0" or type(request_id) not in (int, str):
            return {**response, "error": {"code": -32600, "message": "Invalid request"}}
        method = message.get("method")
        if method == "tools/list":
            schemas = {s.name: s.input_schema for s in PromptDomainVerbs().describe_verbs()}
            return {
                **response,
                "result": {
                    "tools": [
                        {"name": name, "inputSchema": schemas.get(name, {"type": "object"})}
                        for name in AGENT
                        if name in self.binding.capabilities
                    ]
                },
            }
        if method != "tools/call":
            return {**response, "error": {"code": -32601, "message": "Unknown method"}}
        params = message.get("params")
        if not isinstance(params, dict) or not isinstance(name := params.get("name"), str):
            return {**response, "error": {"code": -32602, "message": "Expected tool name"}}
        arguments = params.get("arguments", {})
        meta = params.get("_meta", {})
        key = meta.get("idempotency_key") if isinstance(meta, dict) else None
        if not isinstance(arguments, dict) or not (key is None or isinstance(key, str)):
            return {**response, "error": {"code": -32602, "message": "Invalid tool arguments"}}
        try:
            result = await self.call_tool(name, arguments, key)
        except TaskRuntimeError as exc:
            error: JsonObject = {"code": exc.code, "message": str(exc), "details": exc.details}
            return {
                **response,
                "result": {
                    "isError": True,
                    "structuredContent": error,
                    "content": [{"type": "text", "text": canonical(error).decode()}],
                },
            }
        except (ValueError, KeyError) as exc:
            return {
                **response,
                "result": {"isError": True, "content": [{"type": "text", "text": str(exc)}]},
            }
        return {
            **response,
            "result": {
                "structuredContent": result,
                "content": [{"type": "text", "text": canonical(result).decode()}],
            },
        }

    async def call_tool(
        self, name: str, arguments: JsonObject, idempotency_key: str | None = None
    ) -> JsonObject:
        ctx = self.binding.model_copy(update={"idempotency_key": idempotency_key})
        return await self.handler.dispatch(name, ctx, arguments)


async def event_frames(
    log: EventLog, notifier: EventNotifier, task_id: str, cursor: int, poll_seconds: float
) -> AsyncIterator[str]:
    async for frame in stream_task_events(
        log,
        task_id,
        notifier=notifier,
        after_seq=cursor,
        poll_seconds=poll_seconds,
        heartbeat_seconds=poll_seconds,
    ):
        yield frame


def create_app(
    *,
    store: TaskStore | None = None,
    event_log: EventLog | None = None,
    notifier: EventNotifier | None = None,
    handler: CommandHandler | None = None,
    kernel: PreviewKernel | None = None,
    agent: OfflinePromptAgentExecutor | None = None,
    workspace: Path | None = None,
    policy: PromptApprovalPolicy | None = None,
    poll_seconds: float = 0.05,
    clock: Clock = now,
    data_dir: Path | None = None,
    secrets: tuple[str, ...] = (),
    commit_adapter: WorkspaceFileCommitAdapter | None = None,
    before_execute: Callable[[RunContextProtocol], Awaitable[None]] | None = None,
    lease_seconds: int = 30,
    experiments: ExperimentService | None = None,
    model_provider: ModelProvider | None = None,
    sealed_dir: Path | None = None,
    judge_prefix: tuple[str, ...] = (),
) -> FastAPI:
    if poll_seconds <= 0:
        raise ValueError("Expected positive poll interval")
    workspace = workspace or Path(os.getenv("PROMPT_STUDIO_WORKSPACE", ".prompt-studio"))
    root = data_dir or workspace / "data"
    redaction = RedactionPolicy(secrets)
    read_clock = utc_clock(clock)
    owned = store is None
    durable = None
    if store is None and kernel is None and handler is None:
        root.mkdir(parents=True, exist_ok=True)
        store = SQLiteTaskStore(
            root / "tasks.sqlite3", clock=read_clock, redactor=SecretRedactor(secrets)
        )
    elif store is None:
        runtime = PreviewRuntime(clock=clock)
        store, event_log, notifier = runtime, runtime, runtime
    if isinstance(store, SQLiteTaskStore):
        event_log = event_log or store
        notifier = notifier or store.notifier
        if handler is None and kernel is None:
            root.mkdir(parents=True, exist_ok=True)
            durable = DurableStudio(
                root,
                store,
                commit_adapter or WorkspaceFileCommitAdapter(workspace),
                policy or PromptApprovalPolicy(),
                agent,
                read_clock,
                redaction,
                before_execute,
                lease_seconds,
                poll_seconds,
                experiments,
                model_provider,
                sealed_dir
                or (Path(value) if (value := os.getenv("PROMPT_STUDIO_SEALED_DIR")) else None),
                judge_prefix,
            )
            handler = durable
    if event_log is None or notifier is None:
        raise ValueError("Supply the task store, event log and notifier together")
    if durable is None:
        store.migrate()
    if handler is None:
        kernel = kernel or PreviewKernel(
            WorkspaceFileCommitAdapter(workspace), policy or PromptApprovalPolicy(), clock=clock
        )
        agent = agent or OfflinePromptAgentExecutor(data_dir=root)
        handler = PromptCommands(store, event_log, notifier, kernel, agent, experiments)
    commands: CommandHandler = handler
    log: EventLog = event_log
    signals: EventNotifier = notifier

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if durable is None:
            yield
            return
        stop = asyncio.Event()
        try:
            durable.startup()
            worker = asyncio.create_task(durable.runner.serve_forever(stop))
            try:
                yield
            finally:
                stop.set()
                await worker
        finally:
            if owned:
                durable.store.close()

    app = FastAPI(title="Prompt Studio", version=__version__, lifespan=lifespan)
    app.state.command_handler = commands
    app.state.studio = durable
    registry = (
        durable.experiments.registry
        if durable and isinstance(durable.experiments, LiveExperiments)
        else Registry()
    )
    app.include_router(registry.router(model_provider))

    @app.exception_handler(TaskRuntimeError)
    async def runtime_error(request: Request, exc: TaskRuntimeError) -> JSONResponse:
        return JSONResponse(
            redaction.object({"code": exc.code, "message": str(exc), "details": exc.details}),
            status_code=exc.http_status,
        )

    @app.exception_handler(ValueError)
    async def invalid(request: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(
            {"code": "VALIDATION_ERROR", "message": redaction.text(str(exc))}, status_code=422
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_body(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            {"code": "VALIDATION_ERROR", "message": "Invalid request body"}, status_code=422
        )

    @app.exception_handler(KeyError)
    async def missing(request: Request, exc: KeyError) -> JSONResponse:
        return JSONResponse(
            {"code": "TASK_NOT_FOUND", "message": "Resource does not exist"}, status_code=404
        )

    async def dispatch(request: Request, command: str, body: JsonObject) -> JsonObject:
        actor = request.headers.get("X-Actor", "agent")
        if not actor.strip():
            raise ValueError("Expected X-Actor")
        matching = request.headers.get("If-Match")
        if matching is not None:
            base = matching.strip('"')
            if "base_revision" in body and body["base_revision"] != base:
                raise ValueError("If-Match and base_revision differ")
            body = {**body, "base_revision": base}
        trace = request.headers.get("traceparent", "")
        trace_id = (
            trace.split("-")[1]
            if re.fullmatch(r"00-[a-f0-9]{32}-[a-f0-9]{16}-[a-f0-9]{2}", trace)
            else uid("trace")
        )
        base_revision = body.get("base_revision")
        draft_id = body.get("draft_id")
        ctx = CommandContext(
            command_id=uid("cmd"),
            trace_id=trace_id,
            scope_id=request.headers.get("X-Scope", SCOPE),
            actor=actor,
            capabilities=AGENT
            + (
                HUMAN + ["human", "release.rollback_internal", "release.revert_external"]
                if actor == "reviewer"
                else []
            ),
            draft_id=draft_id if isinstance(draft_id, str) else None,
            idempotency_key=request.headers.get("Idempotency-Key"),
            base_revision=base_revision if isinstance(base_revision, str) else None,
        )
        return await commands.dispatch(command, ctx, body)

    @app.get(PREFIX + "/health")
    async def health(request: Request) -> JsonObject:
        return await dispatch(request, "health", {})

    @app.get(PREFIX + "/scopes")
    async def scopes(request: Request) -> JsonObject:
        return await dispatch(request, "scope", {})

    @app.post(PREFIX + "/drafts")
    async def open_draft(request: Request, body: JsonObject | None = None) -> JsonObject:
        return await dispatch(request, "draft.open", body or {})

    @app.get(PREFIX + "/drafts/{draft_id}")
    async def show(request: Request, draft_id: str) -> JsonObject:
        return await dispatch(request, "draft.show", {"draft_id": draft_id})

    @app.patch(PREFIX + "/drafts/{draft_id}")
    async def patch(request: Request, draft_id: str, body: JsonObject) -> JsonObject:
        return await dispatch(request, "draft.patch", {**body, "draft_id": draft_id})

    @app.get(PREFIX + "/drafts/{draft_id}/diff")
    async def diff(request: Request, draft_id: str) -> JsonObject:
        return await dispatch(request, "draft.diff", {"draft_id": draft_id})

    @app.post(PREFIX + "/evals")
    async def evaluate(request: Request, body: JsonObject) -> JsonObject:
        return await dispatch(request, "eval.run", body)

    @app.get(PREFIX + "/experiments/{experiment_id:path}/archive")
    async def archive(request: Request, experiment_id: str) -> JsonObject:
        return await dispatch(request, "experiment.archive", {"experiment_id": experiment_id})

    @app.get(PREFIX + "/experiments/{experiment_id:path}")
    async def status(request: Request, experiment_id: str) -> JsonObject:
        return await dispatch(request, "experiment.status", {"experiment_id": experiment_id})

    @app.post(PREFIX + "/interventions/{intervention_id}/respond")
    async def respond(request: Request, intervention_id: str, body: JsonObject) -> JsonObject:
        return await dispatch(
            request, "intervention.respond", {**body, "intervention_id": intervention_id}
        )

    @app.post(PREFIX + "/verbs/{verb}")
    async def verb(request: Request, verb: str, body: JsonObject) -> JsonObject:
        if verb not in DOMAIN:
            raise ValueError("Unknown prompt verb")
        return await dispatch(request, verb, body)

    def register_post(path: str, command: str) -> None:
        async def invoke(request: Request, body: JsonObject) -> JsonObject:
            return await dispatch(request, command, body)

        app.post(PREFIX + path, name=command.replace(".", "_"))(invoke)

    register_post("/experiments", "experiment.run")
    register_post("/experiments/compare", "experiment.compare")
    for action in ("preview", "publish", "rollback"):
        register_post("/releases/" + action, "release." + action)

    @app.get(PREFIX + "/releases/{preview_id}/journal")
    async def journal(request: Request, preview_id: str) -> JsonObject:
        return await dispatch(request, "release.status", {"preview_id": preview_id})

    @app.get(PREFIX + "/tasks/{task_id}/events", response_model=None)
    async def events(
        request: Request, task_id: str, after_seq: int = 0
    ) -> JSONResponse | StreamingResponse:
        head = log.get_task_head(task_id)
        if request.headers.get("X-Scope", SCOPE) != head.scope_id:
            raise CapabilityUnauthorizedError("Task outside the bound scope")
        cursor = max(0, after_seq, int(request.headers.get("Last-Event-ID", "0")))
        if "text/event-stream" in request.headers.get("Accept", ""):
            return StreamingResponse(
                stream_task_events(
                    log, task_id, notifier=signals, after_seq=cursor, poll_seconds=poll_seconds
                ),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache"},
            )
        return JSONResponse(
            {
                "events": [e.model_dump(mode="json") for e in log.list_events(task_id, cursor)],
                "last_event_seq": head.last_event_seq,
                "status": head.status,
            }
        )

    return app
