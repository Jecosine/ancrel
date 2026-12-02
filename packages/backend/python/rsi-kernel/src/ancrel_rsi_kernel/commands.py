"""Common authenticated command boundary for host transports and scoped tools."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from ancrel_task_runtime.errors import IdempotencyMismatchError, TaskRuntimeError
from ancrel_task_runtime.models import JsonObject
from pydantic import TypeAdapter

from .errors import (
    CapabilityUnauthorizedError,
    DeliveryUnknownError,
    HumanApprovalRequiredError,
    KernelError,
    RevisionConflictError,
)
from .models import CommandContext, VerbSpec
from .ports import DomainVerbPlugin
from .redaction import RedactionPolicy
from .storage import InvalidRequestError, KernelDatabase, RecordNotFoundError, canonical, digest

Handler = Callable[[str, CommandContext, JsonObject], Awaitable[JsonObject]]
Validator = Callable[[JsonObject, JsonObject], None]
Precondition = Callable[[CommandContext], str]


def _restore_failure(code: str, message: str, details: JsonObject) -> TaskRuntimeError:
    # Resolve only errors already loaded by the host. No imports come from the receipt.
    types = [TaskRuntimeError]
    while types:
        error_type = types.pop()
        if error_type.code == code:
            return error_type(message, details=details)
        types.extend(error_type.__subclasses__())
    return KernelError(message, details=details)


@dataclass(frozen=True)
class _Route:
    spec: VerbSpec
    handler: Handler
    current_revision: Precondition | None


class CommandHandler:
    """Host supplies its schema validator and authenticated principal capabilities.

    A mutating handler must repeat its CAS inside its own storage transaction. Its
    command ID/idempotency key is available for crash reconciliation.
    """

    def __init__(
        self, db: KernelDatabase, validate: Validator, redaction: RedactionPolicy | None = None
    ) -> None:
        self.db = db
        self.validate = validate
        self.redaction = redaction or RedactionPolicy()
        self._routes: dict[str, _Route] = {}

    def register(
        self, spec: VerbSpec, handler: Handler, *, current_revision: Precondition | None = None
    ) -> None:
        if spec.name in self._routes:
            raise ValueError("Command already registered")
        self._routes[spec.name] = _Route(spec.model_copy(deep=True), handler, current_revision)

    def register_plugin(
        self, plugin: DomainVerbPlugin, *, current_revision: Precondition | None = None
    ) -> None:
        for spec in plugin.describe_verbs():
            if not spec.name.startswith(plugin.namespace + "."):
                raise ValueError("Verb is outside plugin namespace")
            self.register(spec, plugin.handle, current_revision=current_revision)

    def describe(self, verb: str) -> VerbSpec:
        if verb not in self._routes:
            raise RecordNotFoundError("Unknown command")
        return self._routes[verb].spec.model_copy(deep=True)

    def error_envelope(self, ctx: CommandContext, verb: str, error: TaskRuntimeError) -> JsonObject:
        """Build the CLI projection from the same structured error used by HTTP."""
        code = "VALIDATION_ERROR" if isinstance(error, RecordNotFoundError) else error.code
        return self.redaction.object(
            {
                "schemaVersion": "ancrel.cli.v1",
                "command": verb,
                "ok": False,
                "requestId": ctx.command_id,
                "traceId": ctx.trace_id,
                "data": None,
                "diagnostics": [],
                "exitCode": 2 if code == "VALIDATION_ERROR" else 1,
                "error": {
                    "code": code,
                    "message": str(error) or code,
                    "details": error.details,
                    "retryable": error.http_status == 503 and code != "DELIVERY_UNKNOWN",
                },
            }
        )

    def _audit(
        self, ctx: CommandContext, verb: str, status: str, bindings: JsonObject | None = None
    ) -> str:
        links: JsonObject = {}
        if bindings:
            for name in ("run_id", "fence_token", "operation_id", "preview_id", "approval_id"):
                if name in bindings and isinstance(bindings[name], (str, int)):
                    links[name] = bindings[name]
        record = self.redaction.object(
            {
                **links,
                "trace_id": ctx.trace_id,
                "command_id": ctx.command_id,
                "task_id": ctx.task_id,
                "draft_id": ctx.draft_id,
                "scope_id": ctx.scope_id,
                "actor": ctx.actor,
                "verb": verb,
                "status": status,
            }
        )
        return json.dumps(record)

    def _reserve(
        self, scope: str, endpoint: str, key: str, request_digest: str
    ) -> JsonObject | None:
        with self.db.transaction(write=True) as db:
            row = db.execute(
                "SELECT digest,result FROM commands WHERE scope=? AND endpoint=? AND key=?",
                (scope, endpoint, key),
            ).fetchone()
            if row is None:
                db.execute(
                    "INSERT INTO commands VALUES (?,?,?,?,NULL)",
                    (scope, endpoint, key, request_digest),
                )
                return None
            if row["digest"] != request_digest:
                raise IdempotencyMismatchError(
                    "Key was used for a different request",
                    details={
                        "idempotency_key": key,
                        "stored_digest": row["digest"],
                        "request_digest": request_digest,
                    },
                )
            if row["result"] is None:
                raise DeliveryUnknownError("Inspect operation state before retrying")
            receipt = json.loads(row["result"])
            if "error" in receipt:
                failure = receipt["error"]
                raise _restore_failure(failure["code"], failure["message"], failure["details"])
            return TypeAdapter(JsonObject).validate_python(receipt["data"])

    async def dispatch(self, verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject:
        try:
            return await self._dispatch(verb, ctx, payload)
        except Exception as exc:
            error: TaskRuntimeError
            if isinstance(exc, TaskRuntimeError):
                error = type(exc)(
                    self.redaction.text(str(exc)), details=self.redaction.object(exc.details)
                )
            else:
                error = KernelError("Command execution failed")
            with self.db.transaction(write=True) as db:
                db.execute(
                    "INSERT INTO audit(record) VALUES (?)",
                    (self._audit(ctx, verb, error.code, payload),),
                )
            raise error from None

    async def _dispatch(self, verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject:
        spec = self.describe(verb)
        route = self._routes[verb]
        try:
            self.validate(spec.input_schema, payload)
        except ValueError as exc:
            raise InvalidRequestError("Command input failed validation") from exc
        if spec.human_only and (
            "human" not in ctx.capabilities or ctx.actor.partition(":")[0] == "agent"
        ):
            raise HumanApprovalRequiredError("Command requires a human actor")
        if spec.capability not in ctx.capabilities:
            raise CapabilityUnauthorizedError("Missing command capability")
        if route.current_revision and not ctx.base_revision:
            raise InvalidRequestError("Command requires base_revision")
        for field, expected in (
            ("scope_id", ctx.scope_id),
            ("draft_id", ctx.draft_id),
            ("task_id", ctx.task_id),
            ("actor", ctx.actor),
            ("base_revision", ctx.base_revision),
        ):
            if field in payload and payload[field] != expected:
                raise CapabilityUnauthorizedError("Command binding mismatch")
        key = ctx.idempotency_key
        endpoint = canonical([spec.idempotency_scope, verb]).decode()
        request_digest = digest(
            canonical([ctx.actor, ctx.task_id, ctx.draft_id, ctx.base_revision, payload])
        )
        if key:
            # Replay is valid even after the first call advanced the target revision.
            existing = self._reserve(ctx.scope_id, endpoint, key, request_digest)
            if existing is not None:
                with self.db.transaction(write=True) as db:
                    db.execute(
                        "INSERT INTO audit(record) VALUES (?)",
                        (self._audit(ctx, verb, "replayed", payload | existing),),
                    )
                return existing
        if route.current_revision and route.current_revision(ctx) != ctx.base_revision:
            if key:
                with self.db.transaction(write=True) as db:
                    db.execute(
                        "DELETE FROM commands WHERE scope=? AND endpoint=? AND key=?",
                        (ctx.scope_id, endpoint, key),
                    )
            raise RevisionConflictError("Command revision has changed")
        try:
            result = self.redaction.object(await route.handler(verb, ctx, payload))
        except TaskRuntimeError as exc:
            # A definitive rejection is replayable. Transport errors and crashes keep the
            # reservation pending until the host reconciles the operation.
            if key and 400 <= exc.http_status < 500:
                failure = self.redaction.object(
                    {"code": exc.code, "message": str(exc), "details": exc.details}
                )
                with self.db.transaction(write=True) as db:
                    db.execute(
                        "UPDATE commands SET result=? WHERE scope=? AND endpoint=? AND key=?",
                        (json.dumps({"error": failure}), ctx.scope_id, endpoint, key),
                    )
            raise
        with self.db.transaction(write=True) as db:
            if key:
                db.execute(
                    "UPDATE commands SET result=? WHERE scope=? AND endpoint=? AND key=?",
                    (json.dumps({"data": result}), ctx.scope_id, endpoint, key),
                )
            db.execute(
                "INSERT INTO audit(record) VALUES (?)",
                (self._audit(ctx, verb, "succeeded", payload | result),),
            )
        return result


CommandRouter = CommandHandler
