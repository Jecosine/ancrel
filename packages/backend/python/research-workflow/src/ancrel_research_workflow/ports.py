"""SPI v1 Protocols and immutable internal call arguments."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal, Protocol

from ancrel_rsi_kernel.models import CommandContext
from ancrel_task_runtime.models import JsonObject, RunLease, Sha256

from .models import (
    Budget,
    InterventionSignal,
    PreferenceRule,
    ProbePlan,
    RefAnchor,
    ScopeSelector,
)


@dataclass(frozen=True)
class Guard:
    root_id: str
    branch_id: str
    mission_version: int
    auth_version: int
    pause_generation: int
    lock_digest: Sha256
    approval_id: str
    lease: RunLease


@dataclass(frozen=True)
class Dispatch:
    guard: Guard
    operation_id: str
    driver_id: str
    plan: ProbePlan
    quota_id: str | None
    ceiling: Budget
    input_digest: Sha256
    request_digest: Sha256


@dataclass(frozen=True)
class Observation:
    operation_id: str
    request_digest: Sha256
    state: Literal["running", "unknown", "completed", "failed", "cancelled", "never_sent"]
    external_id: str | None
    actual: Budget | None
    result_digest: Sha256 | None
    receipt_digest: Sha256 | None


@dataclass(frozen=True)
class Resolution:
    status: Literal["exact", "stale", "ambiguous", "missing"]
    candidates: tuple[RefAnchor, ...]


@dataclass(frozen=True)
class Route:
    applied: tuple[PreferenceRule, ...]
    blocked_ids: tuple[str, ...]
    snapshot_digest: Sha256


class SharedWorkflowEngine(Protocol):
    async def handle(self, verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject: ...
    async def dispatch(self, ctx: CommandContext, request: Dispatch) -> Observation: ...
    async def reconcile(self, ctx: CommandContext, operation_id: str) -> Observation: ...
    def replay(
        self, ctx: CommandContext, root_id: str, *, through_seq: int | None = None
    ) -> tuple[JsonObject, ...]: ...


class RootBudgetLedger(Protocol):
    def available(self, root_id: str, *, quota_id: str | None = None) -> Budget: ...
    def allocate(self, guard: Guard, quota_id: str, ceiling: Budget) -> bool: ...
    def reserve(self, request: Dispatch) -> bool: ...
    def settle(self, observation: Observation) -> bool: ...
    def close(self, root_id: str, quota_id: str) -> bool: ...


class RefResolver(Protocol):
    def capture(
        self,
        snapshot_digest: Sha256,
        target_id: str,
        location: tuple[str, str, int, int],
        *,
        language: str,
        pair_id: str | None = None,
    ) -> RefAnchor: ...
    def resolve(self, anchor: RefAnchor, *, snapshot_digest: Sha256) -> Resolution: ...


class PreferenceRouter(Protocol):
    def propose(
        self, signals: Sequence[InterventionSignal], *, scopes: tuple[ScopeSelector, ...]
    ) -> tuple[PreferenceRule, ...]: ...
    def route(self, rules: Sequence[PreferenceRule], *, context: Mapping[str, str]) -> Route: ...


class DriverAdapter(Protocol):
    @property
    def driver_id(self) -> str: ...
    def estimate(self, plan: ProbePlan, *, input_digest: Sha256) -> Budget: ...
    async def submit(
        self, operation_id: str, plan: ProbePlan, *, input_digest: Sha256, ceiling: Budget
    ) -> Observation: ...
    async def inspect(self, operation_id: str) -> Observation: ...
    async def cancel(self, operation_id: str) -> Observation: ...
    async def reconcile(self, operation_id: str) -> Observation: ...
