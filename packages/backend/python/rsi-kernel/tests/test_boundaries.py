import asyncio
import json
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, Mock, create_autospec

import pytest
from ancrel_rsi_kernel.agent import (
    HostToolGateway,
    reconcile_delivery_unknown,
    send_turn_reconciled,
)
from ancrel_rsi_kernel.commands import CommandHandler
from ancrel_rsi_kernel.errors import (
    CapabilityUnauthorizedError,
    DeliveryUnknownError,
    HumanApprovalRequiredError,
    RevisionConflictError,
)
from ancrel_rsi_kernel.hitl import QuestionDecisionEngine
from ancrel_rsi_kernel.models import CommandContext, VerbSpec
from ancrel_rsi_kernel.ports.runtime import AgentExecutor, SessionBinding
from ancrel_rsi_kernel.redaction import RedactedDeltaStream, RedactionPolicy, StreamRedactor
from ancrel_rsi_kernel.storage import InvalidRequestError
from ancrel_task_runtime.errors import IdempotencyMismatchError, InterventionExpiredError
from ancrel_task_runtime.models import InterventionKind, JsonObject
from ancrel_task_runtime.ports import RunContextProtocol
from conftest import SCHEMAS, Services
from jsonschema import Draft202012Validator

SENTINEL = "synthetic-only-private-value"


def validator(schema: JsonObject, payload: JsonObject) -> None:
    if not Draft202012Validator(schema).is_valid(payload):
        raise ValueError("Invalid payload")


@pytest.mark.asyncio
async def test_router_audits_checks_and_replays_across_transports(host: Services) -> None:
    router = CommandHandler(host.db, validator)
    ctx = host.context("base")
    spec = VerbSpec(
        name="doc.edit",
        input_schema={"type": "object", "required": ["value"]},
        capability="edit",
        human_only=False,
        idempotency_scope="edit",
    )
    head = "base"
    calls = 0

    async def edit(verb: str, context: CommandContext, payload: JsonObject) -> JsonObject:
        nonlocal calls, head
        calls += 1
        head = "new"
        return {"value": payload["value"]}

    router.register(spec, edit, current_revision=lambda _: head)
    with pytest.raises(InvalidRequestError):
        await router.dispatch("doc.edit", ctx, {})
    with pytest.raises(CapabilityUnauthorizedError):
        await router.dispatch("doc.edit", ctx, {"value": 1})
    ctx = ctx.model_copy(update={"capabilities": ["edit"], "task_id": "t", "draft_id": "d"})
    with pytest.raises(InvalidRequestError):
        await router.dispatch(
            "doc.edit", ctx.model_copy(update={"base_revision": None}), {"value": 1}
        )
    with pytest.raises(RevisionConflictError):
        await router.dispatch(
            "doc.edit", ctx.model_copy(update={"base_revision": "old"}), {"value": 1}
        )
    payload = {"base_revision": "base", "value": 1}
    assert await router.dispatch("doc.edit", ctx, payload) == {"value": 1}
    gateway = HostToolGateway(router)
    binding = SessionBinding(scope_id="demo", actor="reviewer", task_id="t", draft_id="d")
    token = gateway.issue_token("s", binding, ["edit"], datetime.now(UTC) + timedelta(minutes=1))
    assert await gateway.invoke("s", token, "key", "doc.edit", payload) == {"value": 1}
    with pytest.raises(IdempotencyMismatchError):
        await router.dispatch("doc.edit", ctx, {"value": 2})
    assert calls == 1
    with host.db.transaction() as db:
        rows = [
            json.loads(r["record"]) for r in db.execute("SELECT record FROM audit ORDER BY seq")
        ]
    assert [r["status"] for r in rows] == [
        "VALIDATION_ERROR",
        "CAPABILITY_UNAUTHORIZED",
        "VALIDATION_ERROR",
        "REVISION_CONFLICT",
        "succeeded",
        "replayed",
        "IDEMPOTENCY_MISMATCH",
    ]
    assert rows[4]["trace_id"] == ctx.trace_id and rows[4]["command_id"] == ctx.command_id


@pytest.mark.asyncio
async def test_gateway_binding_expiry_single_use_and_human_only(host: Services) -> None:
    router = CommandHandler(host.db, validator)
    handler = AsyncMock(return_value={})
    spec = VerbSpec(
        name="doc.edit",
        input_schema={},
        capability="edit",
        human_only=False,
        idempotency_scope="draft",
    )
    router.register(spec, handler)
    router.register(spec.model_copy(update={"name": "doc.approve", "human_only": True}), handler)
    clock = datetime.now(UTC)
    gateway = HostToolGateway(router, lambda: clock)
    binding = SessionBinding(scope_id="demo", actor="agent:writer", task_id="t", draft_id="d")

    def token() -> str:
        return gateway.issue_token(
            "s", binding, ["edit", "human"], clock + timedelta(seconds=1), kind="doc.edit"
        )

    grant = token()
    for session, secret, verb, payload in [
        ("s", "wrong", "doc.edit", {}),
        ("other", grant, "doc.edit", {}),
        ("s", grant, "doc.approve", {}),
        ("s", grant, "doc.edit", {"thread_id": "wrong"}),
        ("s", grant, "doc.edit", {"kind": "wrong"}),
        ("s", grant, "doc.edit", {"draft_id": "other"}),
    ]:
        with pytest.raises(CapabilityUnauthorizedError):
            await gateway.invoke(session, secret, "op", verb, payload)
    expired = token()
    clock += timedelta(seconds=1)
    with pytest.raises(CapabilityUnauthorizedError):
        await gateway.invoke("s", expired, "op", "doc.edit", {})
    grant = token()
    await gateway.invoke("s", grant, "op", "doc.edit", {})
    with pytest.raises(CapabilityUnauthorizedError):
        await gateway.invoke("s", grant, "op", "doc.edit", {})
    assert handler.await_count == 1
    with pytest.raises(HumanApprovalRequiredError):
        await router.dispatch(
            "doc.approve",
            host.context("base").model_copy(
                update={"capabilities": ["edit", "human"], "actor": "agent:writer"}
            ),
            {},
        )


@pytest.mark.asyncio
async def test_ambiguous_operation_never_reexecutes(host: Services) -> None:
    router = CommandHandler(host.db, validator)
    entered = asyncio.Event()
    resumed = asyncio.Event()

    async def blocked(verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject:
        entered.set()
        await resumed.wait()
        return {"done": True}

    router.register(
        VerbSpec(
            name="write",
            input_schema={},
            capability="release.publish",
            human_only=False,
            idempotency_scope="op",
        ),
        blocked,
    )
    ctx = host.context("base")
    first = asyncio.create_task(router.dispatch("write", ctx, {}))
    await entered.wait()
    with pytest.raises(DeliveryUnknownError):
        await router.dispatch("write", ctx, {})
    resumed.set()
    assert await first == {"done": True}
    executor = create_autospec(AgentExecutor, instance=True)
    exists = Mock(return_value=False)
    for status in ("not_delivered", "delivered", "delivery_unknown"):
        executor.reconcile_operation.return_value = status
        if status == "delivery_unknown":
            with pytest.raises(DeliveryUnknownError):
                await reconcile_delivery_unknown(executor, "s", "op", exists)
        else:
            assert await reconcile_delivery_unknown(executor, "s", "op", exists) == status
    assert await reconcile_delivery_unknown(executor, "s", "op", lambda _: True) == "delivered"
    executor.send_turn.assert_not_awaited()
    executor.send_turn.side_effect = ConnectionResetError()
    executor.reconcile_operation.return_value = "delivered"
    assert await send_turn_reconciled(executor, "s", "op", "message", exists) == "delivered"
    executor.send_turn.assert_awaited_once()


@pytest.mark.parametrize("kind", ["question", "runtime_permission", "publish_approval"])
def test_hitl_requires_exact_binding_and_live_deadline(
    host: Services, kind: InterventionKind
) -> None:
    clock = datetime.now(UTC)
    engine = QuestionDecisionEngine(host.db, lambda: clock)
    args = dict(kind=kind, actor="reviewer", revision="rev", target="preview")
    item = engine.open(**args, prompt="Proceed?", deadline=clock + timedelta(seconds=2))
    for field, bad in [
        ("kind", "question" if kind != "question" else "publish_approval"),
        ("actor", "other"),
        ("target", "other"),
        ("revision", "old"),
    ]:
        with pytest.raises((CapabilityUnauthorizedError, RevisionConflictError)):
            engine.respond(item.decision_id, **(args | {field: bad}), answer=True)
    with pytest.raises(InvalidRequestError):
        engine.respond(item.decision_id, **args, answer=True if kind == "question" else "yes")
    answered = engine.respond(
        item.decision_id, **args, answer="yes" if kind == "question" else False
    )
    assert answered.status == "answered"
    with pytest.raises(RevisionConflictError):
        engine.respond(item.decision_id, **args, answer=True)
    late = engine.open(**args, prompt="Proceed?", deadline=clock + timedelta(seconds=1))
    clock += timedelta(seconds=1)
    with pytest.raises(InterventionExpiredError):
        engine.respond(late.decision_id, **args, answer=True)


@pytest.mark.parametrize("secret", [SENTINEL, "across\nlines", "ghp_123456789abcdef"])
def test_stream_redaction_for_every_split(secret: str) -> None:
    data = f"first line\n{secret}\nlast line\n"
    for split in range(len(data) + 1):
        stream = StreamRedactor([] if secret.startswith("ghp_") else [secret])
        output = stream.feed(data[:split]) + stream.feed(data[split:]) + stream.finish()
        assert output == "first line\n[REDACTED]\nlast line\n"
    stream = StreamRedactor()
    output = (
        "".join(stream.feed(c) for c in "Authorization: Bearer secret-token\n") + stream.finish()
    )
    assert "secret-token" not in output


@pytest.mark.asyncio
async def test_sentinel_absent_from_persisted_events_errors_and_audit(host: Services) -> None:
    policy = RedactionPolicy([SENTINEL])
    run = create_autospec(RunContextProtocol, instance=True)
    stream = RedactedDeltaStream(run, policy)
    for char in f"safe\nvalue={SENTINEL}":
        stream.feed(char)
    stream.finish()
    events = json.dumps([c.args for c in run.emit.call_args_list])
    assert SENTINEL not in events and "[REDACTED]" in events
    router = CommandHandler(host.db, validator, policy)
    ctx = host.context("base").model_copy(update={"trace_id": SENTINEL})
    spec = VerbSpec(
        name="fail",
        input_schema={},
        capability="release.publish",
        human_only=False,
        idempotency_scope="op",
    )
    router.register(
        spec,
        AsyncMock(
            side_effect=RevisionConflictError(
                SENTINEL, details={"items": [SENTINEL], "password": "private"}
            )
        ),
    )
    with pytest.raises(RevisionConflictError) as exc:
        await router.dispatch("fail", ctx, {})
    with pytest.raises(RevisionConflictError) as replay:
        await router.dispatch("fail", ctx, {})
    assert replay.value.details == exc.value.details
    with host.db.transaction() as db:
        audit = db.execute("SELECT record FROM audit").fetchone()["record"]
    assert SENTINEL not in audit and "[REDACTED]" in audit
    wire = router.error_envelope(ctx, "fail", exc.value)
    Draft202012Validator(json.loads((SCHEMAS / "cli-envelope.v1.json").read_text())).validate(wire)
    assert SENTINEL not in json.dumps(wire) and "private" not in json.dumps(wire)
