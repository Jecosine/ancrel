from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Literal, Protocol

from ancrel_task_runtime.models import Identifier, JsonObject, Sha256, WireModel
from pydantic import NonNegativeInt

from ..models import EvaluationRun, ExternalRevert, Ratio, ReleasePreview, Verdict


class TargetSnapshot(WireModel):
    digest: Sha256
    version: str | None = None
    conflicted: bool = False


@dataclass(frozen=True)
class CommitIdentity:
    """Trusted journal identity supplied outside the approved artifact bytes."""

    release_id: str
    preview_id: str
    operation_id: str | None = None
    trace_id: str | None = None
    reverting: bool = False


commit_identity: ContextVar[CommitIdentity | None] = ContextVar("commit_identity", default=None)


@contextmanager
def bind_commit(identity: CommitIdentity) -> Iterator[None]:
    token = commit_identity.set(identity)
    try:
        yield
    finally:
        commit_identity.reset(token)


class ApplyResult(WireModel):
    post_digest: Sha256


class CommitAdapter(Protocol):
    @property
    def supports_external_revert(self) -> bool: ...
    def inspect_target(self, uri: str) -> TargetSnapshot: ...
    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult: ...
    def verify_applied(self, uri: str, expected_post_digest: str) -> bool: ...
    def revert_external(self, request: ExternalRevert, previous_payload: bytes) -> ApplyResult: ...


class PolicyDecision(WireModel):
    allowed: bool
    reason: str


class ApprovalPolicy(Protocol):
    @property
    def policy_version(self) -> str: ...
    def check_release(
        self, preview: ReleasePreview, eval_result: EvaluationRun, ack_unverified: bool
    ) -> PolicyDecision: ...


class RolloutState(WireModel):
    rollout_id: Identifier
    phase: Literal["shadow", "canary", "promoted", "rolled_back"]
    traffic_ratio: Ratio
    active_digest: Sha256


class ShadowReport(WireModel):
    rollout_id: Identifier
    sample_count: NonNegativeInt
    divergence_rate: Ratio
    invariant_violations: tuple[str, ...]
    verdict: Verdict


class RolloutAdapter(CommitAdapter, Protocol):
    """Optional host-managed routing. Rollback restores the previous route."""

    async def start_shadow(
        self, uri: str, candidate_digest: Sha256, window_id: str
    ) -> RolloutState: ...
    async def record_shadow_observation(
        self, rollout_id: str, observation: JsonObject
    ) -> ShadowReport: ...
    async def promote_canary(self, rollout_id: str, traffic_ratio: Ratio) -> RolloutState: ...
    async def rollback_rollout(self, rollout_id: str, reason: str) -> RolloutState: ...
    async def get_state(self, rollout_id: str) -> RolloutState: ...
