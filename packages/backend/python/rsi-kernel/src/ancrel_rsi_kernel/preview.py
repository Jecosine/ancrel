"""Material- and evidence-bound human release approval."""

from datetime import timedelta

from .drafts import head, revision
from .errors import (
    PreviewExpiredError,
    RevisionConflictError,
    UnverifiedReleaseBlockedError,
    WritebackConflictHeldError,
)
from .evaluation import DEFAULT_TIERS, VersionedApprovalPolicy, evaluation_digest, validate_evidence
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
        tier_order: tuple[str, ...] | None = None,
    ) -> None:
        if ttl_seconds <= 0:
            raise ValueError("Preview TTL must be positive")
        self.journal = journal
        if tier_order is None:
            tier_order = (
                policy.tier_order if isinstance(policy, VersionedApprovalPolicy) else DEFAULT_TIERS
            )
        self.tier_order = tier_order
        self.policy = policy or VersionedApprovalPolicy(tier_order=tier_order)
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
        validate_evidence(evaluation, tier_order=self.tier_order)
        material_digest = digest(material)
        if evaluation.candidate_digest != material_digest:
            raise RevisionConflictError("Evaluation belongs to different material")
        target_digest = self.journal.adapter.inspect_target(target_uri).digest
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
                target_pre_sha256=target_digest,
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
        # Hold only this preview's process-lifetime fence across the remote operation.
        with self.journal.owner(preview_id):
            return self._submit(preview_id, material, ctx, reason, ack_unverified)

    def _submit(
        self,
        preview_id: str,
        material: bytes,
        ctx: CommandContext,
        reason: str,
        ack_unverified: bool,
    ) -> ReleaseRecord:
        with self.journal.db.transaction() as db:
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
            parent = revision(db, preview.base_revision).artifact
        if self.journal.clock() >= preview.expires_at:
            raise PreviewExpiredError("Preview has expired")
        if not ctx.base_revision:
            raise InvalidRequestError("Publish requires base_revision")
        snapshot = self.journal.adapter.inspect_target(preview.target_uri)
        if (
            ctx.base_revision != preview.base_revision
            or digest(material) != preview.material_sha256
            or (not snapshot.conflicted and snapshot.digest != preview.target_pre_sha256)
        ):
            raise RevisionConflictError("Material, base revision or target changed since preview")
        evaluation = EvaluationRun.model_validate_json(row["evaluation"])
        decision = self.policy.check_release(preview, evaluation, ack_unverified)
        if not decision.allowed or (preview.requires_unverified_ack and ack_unverified is not True):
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
        artifact = self.journal.artifacts.put(material, parent.artifact_id)
        with self.journal.db.transaction(write=True) as db:
            if self.journal.clock() >= preview.expires_at:
                raise PreviewExpiredError("Preview expired before target write")
            if head(db, preview.scope_id) != preview.base_revision:
                raise RevisionConflictError("Accepted revision changed")
            entry = self.journal._intent(db, preview, approval, artifact)
            if snapshot.conflicted:
                self.journal._transition(db, entry, "CONFLICT_HELD", snapshot.digest)
        if snapshot.conflicted:
            raise WritebackConflictHeldError(
                "External target requires review", details=snapshot.model_dump(mode="json")
            )
        return self.journal._apply(entry, material, ctx)
