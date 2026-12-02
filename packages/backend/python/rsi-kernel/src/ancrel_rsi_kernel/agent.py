"""Scoped in-process tool grants and ambiguous agent transport reconciliation."""

import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from threading import Lock

from ancrel_task_runtime.models import JsonObject

from .commands import CommandHandler
from .errors import CapabilityUnauthorizedError, DeliveryUnknownError
from .models import CommandContext
from .ports.runtime import AgentExecutor, DeliveryStatus, SessionBinding
from .storage import digest, now


@dataclass(frozen=True)
class _Grant:
    session: str
    binding: SessionBinding
    capabilities: frozenset[str]
    expires: datetime
    kind: str | None


class HostToolGateway:
    """Trusted session bootstrap issues one-use grants. A restart invalidates open grants."""

    def __init__(self, handler: CommandHandler, clock: Callable[[], datetime] = now) -> None:
        self.handler = handler
        self.clock = clock
        self._grants: dict[str, _Grant] = {}
        self._lock = Lock()

    def issue_token(
        self,
        session_id: str,
        binding: SessionBinding,
        capabilities: list[str],
        expires_at: datetime,
        *,
        kind: str | None = None,
    ) -> str:
        if not session_id or expires_at.tzinfo is None or expires_at <= self.clock():
            raise CapabilityUnauthorizedError("Invalid session or expiry")
        token = secrets.token_urlsafe(32)
        with self._lock:
            self._grants = {k: v for k, v in self._grants.items() if v.expires > self.clock()}
            self._grants[digest(token.encode())] = _Grant(
                session_id, binding, frozenset(capabilities) - {"human"}, expires_at, kind
            )
        return token

    async def invoke(
        self, session_id: str, token: str, operation_id: str, verb: str, payload: JsonObject
    ) -> JsonObject:
        key = digest(token.encode())
        with self._lock:
            grant = self._grants.get(key)
            if not grant or grant.session != session_id or grant.expires <= self.clock():
                raise CapabilityUnauthorizedError("Invalid or expired tool grant")
            spec = self.handler.describe(verb)
            if (
                spec.human_only
                or spec.capability not in grant.capabilities
                or (grant.kind is not None and grant.kind != payload.get("kind", verb))
                or payload.get("thread_id", session_id) != session_id
                or payload.get("session_id", session_id) != session_id
            ):
                raise CapabilityUnauthorizedError("Tool grant does not authorize this command")
            del self._grants[key]
        base = payload.get("base_revision")
        ctx = CommandContext(
            command_id=operation_id,
            trace_id=operation_id,
            actor=grant.binding.actor,
            scope_id=grant.binding.scope_id,
            draft_id=grant.binding.draft_id,
            task_id=grant.binding.task_id,
            capabilities=sorted(grant.capabilities),
            idempotency_key=operation_id,
            base_revision=base if isinstance(base, str) else None,
        )
        return await self.handler.dispatch(verb, ctx, payload)


async def reconcile_delivery_unknown(
    executor: AgentExecutor,
    session_id: str,
    operation_id: str,
    artifact_exists: Callable[[str], bool],
) -> DeliveryStatus:
    """Only an authoritative negative operation result and absent artifact permit retry."""
    if artifact_exists(operation_id):
        return "delivered"
    try:
        status = await executor.reconcile_operation(session_id, operation_id)
    except (ConnectionError, TimeoutError):
        status = "delivery_unknown"
    if status == "delivered" or artifact_exists(operation_id):
        return "delivered"
    if status == "not_delivered":
        return status
    raise DeliveryUnknownError(
        "Operation delivery is unresolved", details={"operation_id": operation_id}
    )


async def send_turn_reconciled(
    executor: AgentExecutor,
    session_id: str,
    operation_id: str,
    prompt: str,
    artifact_exists: Callable[[str], bool],
) -> DeliveryStatus:
    try:
        status = await executor.send_turn(session_id, operation_id, prompt)
    except (ConnectionError, TimeoutError):
        status = "delivery_unknown"
    if status == "delivery_unknown":
        return await reconcile_delivery_unknown(executor, session_id, operation_id, artifact_exists)
    return status
