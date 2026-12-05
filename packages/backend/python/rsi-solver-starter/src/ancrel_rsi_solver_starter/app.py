"""Solver Starter ASGI factory. The host owns sandbox, judge and artifact paths."""

import asyncio
import hmac
import os
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from ancrel_rsi_evolution.cascade import CascadeEvaluator
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_evolution.host_helpers import HostExperimentHelper
from ancrel_rsi_evolution.map_elites import MapElitesArchive
from ancrel_rsi_evolution.models import CascadeConfig, TierSpec
from ancrel_rsi_evolution.ports import (
    CascadeEvaluatorPort,
    HostExperimentHelperPort,
    ModelProvider,
    MutationOperator,
    ScopedCodeOntologyAdapterPort,
    SealedHoldoutEvaluator,
)
from ancrel_rsi_kernel.commands import CommandHandler
from ancrel_rsi_kernel.errors import DeliveryUnknownError, RevisionConflictError
from ancrel_rsi_kernel.models import CommandContext, VerbSpec
from ancrel_rsi_kernel.ports.sandbox import SandboxRunner
from ancrel_rsi_kernel.sandbox import ContainerSandboxRunner
from ancrel_rsi_kernel.storage import InvalidRequestError, new_id
from ancrel_task_runtime.errors import TaskRuntimeError
from ancrel_task_runtime.models import JsonObject
from ancrel_task_runtime.runner import TaskRunner
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from ancrel_task_runtime.sse import stream_task_events
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import TypeAdapter

from .cascade import DisabledJudge, SolverEvaluation
from .experiments import SCOPE, ArchiveFactory, Experiments, JudgeFactory, preset_judge
from .host import Host
from .policy import scoped_ontology
from .receipts import BaselineReceipts
from .routes import ROUTES
from .tiers import WORKSPACE, BenchmarkTier, Execution, Mode
from .workspace import SolverCodec

PREFIX = "/api/v1/"
# Docker Official Image python:3.12-slim, pinned by multi-platform manifest digest.
DEFAULT_IMAGE = "python@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016"


def create_app(
    *,
    root: Path | None = None,
    mode: Mode | None = None,
    image: str | None = None,
    runtime_binary: str | None = None,
    runtime_socket: str | None = None,
    scope_workspace: Path = WORKSPACE,
    comparison_observations: Path | None = None,
    sealed_worker_prefix: tuple[str, ...] = (),
    sandbox: SandboxRunner | None = None,
    ontology: ScopedCodeOntologyAdapterPort | None = None,
    cascade: CascadeEvaluatorPort | None = None,
    cascade_type: type[CascadeEvaluatorPort] | None = None,
    archive: ArchiveFactory | None = None,
    helper: HostExperimentHelperPort | None = None,
    provider: ModelProvider | None = None,
    sealed: JudgeFactory | None = None,
    mutator: MutationOperator | None = None,
    reviewer_token: str | None = None,
) -> FastAPI:
    root = (root or Path(os.getenv("SOLVER_WORKSPACE", ".solver-starter"))).resolve()
    profile = mode or TypeAdapter(Mode).validate_python(os.getenv("SOLVER_MODE", "production"))
    receipts = None
    if sandbox is None and profile == "production":
        sandbox = ContainerSandboxRunner(
            image or os.getenv("SOLVER_IMAGE") or DEFAULT_IMAGE,
            runtime_binary=runtime_binary,
            socket=runtime_socket or os.getenv("SOLVER_RUNTIME_SOCKET"),
        )
        if cascade is None and cascade_type is None:
            root.mkdir(parents=True, exist_ok=True)
            receipts = BaselineReceipts(root / "baselines.sqlite3", sandbox.image)
    execution = Execution(profile, sandbox)
    codec = SolverCodec(
        root / "frozen",
        ontology or scoped_ontology(ScopedCodeOntologyAdapter, scope_workspace),
        presets_only=execution.local,
    )
    archive = archive or MapElitesArchive.from_config
    helper = helper or HostExperimentHelper()
    if cascade is None and cascade_type is None and not execution.local:
        cascade_type = CascadeEvaluator
    if (
        (execution.local or sealed_worker_prefix)
        and sealed is None
        and (location := os.getenv("SOLVER_SEALED_DIR"))
    ):

        def configured_judge(key: str, seed: int) -> SealedHoldoutEvaluator:
            return preset_judge(root, Path(location).resolve(), key, seed, sealed_worker_prefix)

        sealed = configured_judge

    def evaluate(seed: int, judge: SealedHoldoutEvaluator | None) -> SolverEvaluation:
        tier0 = BenchmarkTier("tier0_invariants", execution, codec.directory, seed=seed)
        tier1 = BenchmarkTier("tier1_dev_benchmark", execution, codec.directory, seed=seed)
        engine = cascade
        if cascade_type is not None:
            config = CascadeConfig(
                tiers=(
                    TierSpec(tier=tier0.tier, suite_id="solver-invariants"),
                    TierSpec(tier=tier1.tier, suite_id="solver-dev"),
                    TierSpec(tier="tier2_sealed_holdout", suite_id="solver-window-v1"),
                )
            )
            engine = cascade_type.from_config(
                config, tier0=tier0, tier1=tier1, sealed=judge or DisabledJudge()
            )
        return SolverEvaluation(
            tier0,
            tier1,
            local=execution.local,
            cascade=engine,
            sealed=judge,
        )

    host = Host(root, codec, execution, evaluate)
    tasks = SQLiteTaskStore(root / "tasks.sqlite3")
    tasks.migrate()
    host.experiments = Experiments(
        root,
        tasks,
        codec,
        evaluate,
        host.revision,
        archive,
        helper,
        provider,
        sealed,
        mutator,
        comparison_observations,
        receipts,
    )
    runner = TaskRunner(tasks, [host.experiments], poll_seconds=0.05)
    handler = CommandHandler(host.db, lambda schema, value: None)
    token = reviewer_token or os.getenv("SOLVER_REVIEWER_TOKEN")
    human = {"release.publish", "release.revert"}
    for verb in ROUTES:
        handler.register(
            VerbSpec(
                name=verb,
                capability=verb,
                human_only=verb in human,
                input_schema={},
                idempotency_scope=SCOPE,
            ),
            host.handle,
        )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        stop = asyncio.Event()
        worker = asyncio.create_task(runner.serve_forever(stop))
        try:
            yield
        finally:
            stop.set()
            await worker
            tasks.close()

    app = FastAPI(title="Solver Starter", lifespan=lifespan)
    app.state.host = host

    @app.exception_handler(TaskRuntimeError)
    async def error(request: Request, exc: TaskRuntimeError) -> JSONResponse:
        return JSONResponse(
            {
                "code": exc.code,
                "message": str(exc),
                "details": exc.details,
                "retryable": getattr(exc, "retryable", False),
            },
            status_code=exc.http_status,
        )

    @app.get("/health")
    @app.get(PREFIX + "health")
    def health() -> JsonObject:
        try:
            caps = execution.ready().declared_capabilities()
            return {
                "mode": execution.mode,
                "ready": True,
                "capabilities": caps.model_dump(mode="json"),
            }
        except TaskRuntimeError as exc:
            return {
                "mode": execution.mode,
                "ready": False,
                "code": exc.code,
                "details": exc.details,
            }

    def endpoint(verb: str) -> Callable[[Request], Awaitable[JsonObject]]:
        async def dispatch(request: Request) -> JsonObject:
            try:
                raw = await request.body()
                body = TypeAdapter(JsonObject).validate_json(raw) if raw else {}
            except ValueError as exc:
                raise InvalidRequestError("Expected a JSON object") from exc
            for k, v in request.path_params.items():
                if k in body and body[k] != v:
                    raise InvalidRequestError("Path and body disagree")
                body[k] = v
            if verb in ("experiment.grid", "experiment.pareto"):
                body["view"] = verb.partition(".")[2]
            elif verb == "experiment.diff":
                body["candidate_id"] = request.query_params.get("candidate_id", "")
            elif verb == "experiment.archive":
                body["view"] = request.query_params.get("view", "all")
            actor = request.headers.get("X-Actor", "agent").strip()
            caps = sorted(ROUTES.keys() - human)
            if actor == "reviewer" and (
                execution.local
                or (
                    token
                    and hmac.compare_digest(
                        request.headers.get("Authorization", ""), "Bearer " + token
                    )
                )
            ):
                caps += ["human", "release.rollback_internal", *sorted(human)]
            if not actor:
                raise InvalidRequestError("Actor is empty")
            match = request.headers.get("If-Match")
            if match:
                match = match.strip('"')
                if body.get("base_revision", match) != match:
                    raise RevisionConflictError("If-Match differs from base_revision")
                body["base_revision"] = match
            trace = re.fullmatch(
                r"00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}",
                request.headers.get("traceparent", ""),
            )
            for binding in ("draft_id", "base_revision"):
                if binding in body and not isinstance(body[binding], str):
                    raise InvalidRequestError(f"Expected a string for {binding}")
            ctx = CommandContext(
                command_id=new_id(),
                trace_id=trace[1] if trace else new_id(),
                scope_id=SCOPE,
                actor=actor,
                capabilities=caps,
                draft_id=str(body["draft_id"]) if "draft_id" in body else None,
                base_revision=str(body["base_revision"]) if "base_revision" in body else None,
                idempotency_key=request.headers.get("Idempotency-Key"),
            )
            try:
                return await handler.dispatch(verb, ctx, body)
            except DeliveryUnknownError:
                if verb != "experiment.run":
                    raise
                return await host.experiments.run(
                    ctx,
                    {k: v for k, v in body.items() if k != "base_revision"},
                    host.drafts.accepted(SCOPE).revision_id,
                    replay=True,
                )

        return dispatch

    for verb, (method, path) in ROUTES.items():
        app.add_api_route(PREFIX + path, endpoint(verb), methods=[method], name=verb)

    @app.get(PREFIX + "tasks/{task_id}/events", response_model=None)
    async def events(
        request: Request, task_id: str, after_seq: int = 0
    ) -> StreamingResponse | JSONResponse:
        task = tasks.get_task_head(task_id)
        try:
            cursor = max(after_seq, int(request.headers.get("Last-Event-ID", "0")), 0)
        except ValueError as exc:
            raise InvalidRequestError("Invalid event cursor") from exc
        if "text/event-stream" in request.headers.get("Accept", ""):
            return StreamingResponse(
                stream_task_events(tasks, task_id, after_seq=cursor, poll_seconds=0.2),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache"},
            )
        return JSONResponse(
            {
                "status": task.status,
                "last_event_seq": task.last_event_seq,
                "events": [
                    event.model_dump(mode="json") for event in tasks.list_events(task_id, cursor)
                ],
            }
        )

    return app
