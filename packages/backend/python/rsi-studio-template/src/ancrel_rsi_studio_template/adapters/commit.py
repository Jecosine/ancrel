import fcntl
import os
import tempfile
from pathlib import Path
from typing import Literal

from ancrel_rsi_kernel.errors import WritebackConflictHeldError
from ancrel_rsi_kernel.evaluation import evaluation_digest
from ancrel_rsi_kernel.models import EvaluationRun, ExternalRevert, ReleasePreview
from ancrel_rsi_kernel.ports.commit import ApplyResult, PolicyDecision, TargetSnapshot

from .evidence import CASES
from .ontology import digest

TARGET = "prompts/support-summary.yaml"


class AbsentPreimage(bytes):
    """An absent file has the empty byte digest but must be removed on revert."""


class WorkspaceFileCommitAdapter:
    supports_external_revert = True

    def __init__(self, workspace: Path) -> None:
        self.workspace = workspace.resolve()

    def _path(self, uri: str) -> Path:
        target = self.workspace / TARGET
        if uri != TARGET or target.resolve() != target:
            raise ValueError("Target must be the workspace prompt file")
        return target

    def read(self, uri: str) -> bytes | None:
        try:
            return self._path(uri).read_bytes()
        except FileNotFoundError:
            return None

    def inspect_target(self, uri: str) -> TargetSnapshot:
        return TargetSnapshot(digest=digest(self.read(uri) or b""))

    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        return self._replace(uri, expected_digest, payload)

    def _replace(self, uri: str, expected_digest: str, payload: bytes | None) -> ApplyResult:
        target = self._path(uri)
        target.parent.mkdir(parents=True, exist_ok=True)
        # Lock the directory across cooperating writers, including separate host processes.
        directory = os.open(target.parent, os.O_RDONLY)
        try:
            fcntl.flock(directory, fcntl.LOCK_EX)
            if payload is None:
                if self.inspect_target(uri).digest != expected_digest:
                    raise WritebackConflictHeldError("Target changed since preview")
                target.unlink(missing_ok=True)
            else:
                with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as staged:
                    temp = Path(staged.name)
                    try:
                        staged.write(payload)
                        staged.flush()
                        os.fsync(staged.fileno())
                        if self.inspect_target(uri).digest != expected_digest:
                            raise WritebackConflictHeldError("Target changed since preview")
                        os.replace(temp, target)
                    finally:
                        temp.unlink(missing_ok=True)
            os.fsync(directory)
        finally:
            os.close(directory)
        return ApplyResult(post_digest=digest(payload or b""))

    def verify_applied(self, uri: str, expected_post_digest: str) -> bool:
        return self.inspect_target(uri).digest == expected_post_digest

    def revert_external(
        self, request: ExternalRevert, previous_payload: bytes | None
    ) -> ApplyResult:
        return self._replace(
            request.target_uri,
            request.expected_target_digest,
            None if isinstance(previous_payload, AbsentPreimage) else previous_payload,
        )


class PromptApprovalPolicy:
    def __init__(self, mode: Literal["strict", "allow_unverified_with_ack"] = "strict") -> None:
        if mode not in ("strict", "allow_unverified_with_ack"):
            raise ValueError("Unknown approval policy")
        self.mode = mode

    @property
    def policy_version(self) -> str:
        return f"prompt-v1/{self.mode}"

    def check_release(
        self, preview: ReleasePreview, eval_result: EvaluationRun, ack_unverified: bool
    ) -> PolicyDecision:
        if (
            preview.material_sha256 != eval_result.candidate_digest
            or preview.eval_run_id != eval_result.eval_run_id
            or preview.eval_verdict != eval_result.verdict
            or preview.eval_verdict_digest != evaluation_digest(eval_result)
        ):
            return PolicyDecision(allowed=False, reason="Evidence does not match the preview")
        if eval_result.verdict == "passed":
            covered = {case.case_id for case in CASES}
            verified = (
                eval_result.trust_level == "verified"
                and {o.case_id for o in eval_result.outcomes} == covered
                and eval_result.unique_case_count == len(covered)
                and all(
                    o.verdict == "passed" and o.trust_level == "verified" and not o.violations
                    for o in eval_result.outcomes
                )
                and all(t.coverage == 1 for t in eval_result.tiers)
                and not eval_result.violations
            )
            return PolicyDecision(
                allowed=verified,
                reason="Verified cases passed"
                if verified
                else "Expected verified coverage of all support summaries",
            )
        allowed = (
            eval_result.verdict in ("not_evaluated", "untrusted")
            and self.mode == "allow_unverified_with_ack"
            and ack_unverified
        )
        return PolicyDecision(
            allowed=allowed,
            reason="Reviewer acknowledged evidence limits"
            if allowed
            else "Evidence does not meet release policy",
        )
