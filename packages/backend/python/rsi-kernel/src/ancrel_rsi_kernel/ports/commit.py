from typing import Protocol

from ancrel_task_runtime.models import Sha256, WireModel

from ..models import EvaluationRun, ExternalRevert, ReleasePreview


class TargetSnapshot(WireModel):
    digest: Sha256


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
