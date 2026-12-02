"""Material- and evidence-bound human release approval."""

from datetime import timedelta

from .drafts import head
from .errors import (
    PreviewExpiredError,
    RevisionConflictError,
    UnverifiedReleaseBlockedError,
    WritebackConflictHeldError,
)
from .evaluation import VersionedApprovalPolicy, evaluation_digest, validate_evidence
from .models import (
    ApprovalRecord,
    CommandContext,
    EvaluationRun,
    ReleasePreview,
    ReleaseRecord,
    UnifiedDiffPayload,
)
from .ports import ApprovalPolicy
from .storage import InvalidRequestError, digest, new_id, one
from .writeback import WritebackJournal, authorize


class ReleasePreviewManager:
    def __init__(
        self,
        journal: WritebackJournal,
        policy: ApprovalPolicy | None = None,
        *,
        ttl_seconds: int = 900,
    ) -> None:
        if ttl_seconds <= 0:
            raise ValueError("Preview TTL must be positive")
        self.journal = journal
        self.policy = policy or VersionedApprovalPolicy()
        self.ttl = timedelta(seconds=ttl_seconds)

    def get(self, preview_id: str) -> ReleasePreview:
        with self.journal.db.transaction() as db:
            return ReleasePreview.model_validate_json(
                one(db, "SELECT record FROM previews WHERE id=?", preview_id)["record"]
            )

    def create(
        self,
        *,
        scope_id: str,
        base_revision: str,
        material: bytes,
        evaluation: EvaluationRun,
        diff: UnifiedDiffPayload,
        target_uri: str,
    ) -> ReleasePreview:
        validate_evidence(evaluation)
        material_digest = digest(material)
        if evaluation.candidate_digest != material_digest:
            raise RevisionConflictError("Evaluation belongs to different material")
        with self.journal.db.transaction(write=True) as db:
            if head(db, scope_id) != base_revision:
                raise RevisionConflictError("Accepted base revision changed")
            preview = ReleasePreview(
                preview_id=new_id(),
                scope_id=scope_id,
                base_revision=base_revision,
                material_sha256=material_digest,
                eval_run_id=evaluation.eval_run_id,
                eval_verdict=evaluation.verdict,
                eval_verdict_digest=evaluation_digest(evaluation),
                requires_unverified_ack=evaluation.verdict in ("not_evaluated", "untrusted"),
                diff_digest=digest(diff.diff.encode()),
                target_uri=target_uri,
                target_pre_sha256=self.journal.adapter.inspect_target(target_uri).digest,
                expires_at=self.journal.clock() + self.ttl,
            )
            db.execute(
                "INSERT INTO previews VALUES (?,?,?)",
                (preview.preview_id, preview.model_dump_json(), evaluation.model_dump_json()),
            )
        return preview

    def submit(
        self,
        preview_id: str,
        *,
        material: bytes,
        ctx: CommandContext,
        reason: str,
        ack_unverified: bool = False,
    ) -> ReleaseRecord:
        with self.journal.db.transaction(write=True) as db:
            row = one(db, "SELECT * FROM previews WHERE id=?", preview_id)
            preview = ReleasePreview.model_validate_json(row["record"])
            authorize(ctx, preview.scope_id, "release.publish")
            prior = db.execute(
                "SELECT receipt FROM journals WHERE preview=?", (preview_id,)
            ).fetchone()
            if prior is not None:
                if prior["receipt"]:
                    return ReleaseRecord.model_validate_json(prior["receipt"])
                raise WritebackConflictHeldError("Writeback needs reconciliation or a new preview")
            if self.journal.clock() >= preview.expires_at:
                raise PreviewExpiredError("Preview has expired")
            if not ctx.base_revision:
                raise InvalidRequestError("Publish requires base_revision")
            if (
                ctx.base_revision != preview.base_revision
                or head(db, preview.scope_id) != preview.base_revision
                or digest(material) != preview.material_sha256
                or self.journal.adapter.inspect_target(preview.target_uri).digest
                != preview.target_pre_sha256
            ):
                raise RevisionConflictError(
                    "Material, base revision or target changed since preview"
                )
            evaluation = EvaluationRun.model_validate_json(row["evaluation"])
            decision = self.policy.check_release(preview, evaluation, ack_unverified)
            if not decision.allowed or (
                preview.requires_unverified_ack and ack_unverified is not True
            ):
                raise UnverifiedReleaseBlockedError(decision.reason)
            if not reason.strip():
                raise InvalidRequestError("Approval requires a reason")
            approval = ApprovalRecord(
                approval_id=new_id(),
                preview_id=preview_id,
                actor=ctx.actor,
                policy_version=self.policy.policy_version,
                reason=reason,
                approved_at=self.journal.clock(),
                unverified_acknowledged_by=ctx.actor if preview.requires_unverified_ack else None,
            )
            self.journal._intent(db, preview, approval, material)
        return self.journal._apply(preview, material)
