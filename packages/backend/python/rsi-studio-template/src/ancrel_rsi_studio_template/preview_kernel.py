"""Volatile draft and release services used by the checkout demonstration."""

from dataclasses import dataclass
from datetime import timedelta

from ancrel_rsi_kernel.errors import (
    HumanApprovalRequiredError,
    PreviewExpiredError,
    RevisionConflictError,
    UnverifiedReleaseBlockedError,
    WritebackConflictHeldError,
)
from ancrel_rsi_kernel.evaluation import evaluation_digest
from ancrel_rsi_kernel.models import (
    ApprovalRecord,
    CommandContext,
    Draft,
    EvaluationRun,
    ExternalRevert,
    InternalRollback,
    ReleasePreview,
    ReleaseRecord,
    UnifiedDiffPayload,
    WritebackJournalEntry,
)
from ancrel_rsi_kernel.storage import now
from ancrel_task_runtime.models import JsonObject

from .adapters.commit import TARGET, PromptApprovalPolicy, WorkspaceFileCommitAdapter
from .adapters.ontology import PromptOntologyAdapter, digest, initial_bundle
from .clock import Clock, utc_clock
from .preview_runtime import uid

SCOPE = "support-summary"


def required(body: JsonObject, key: str) -> str:
    value = body.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Expected a nonempty {key}")
    return value


@dataclass(frozen=True)
class PinnedPreview:
    record: ReleasePreview
    draft: Draft
    previous: bytes | None


class PreviewKernel:
    def __init__(
        self,
        commit: WorkspaceFileCommitAdapter,
        policy: PromptApprovalPolicy,
        *,
        clock: Clock = now,
    ) -> None:
        self.clock = utc_clock(clock)
        self.ontology = PromptOntologyAdapter()
        self.commit = commit
        self.policy = policy
        seed = initial_bundle()
        self.accepted = self.ontology.compute_digest(seed)
        self.materials = {self.accepted: seed}
        self.drafts: dict[str, Draft] = {}
        self.evals: dict[str, EvaluationRun] = {}
        self.previews: dict[str, PinnedPreview] = {}
        self.published: dict[str, JsonObject] = {}
        self.releases: dict[str, PinnedPreview] = {}
        self.journal: dict[str, WritebackJournalEntry] = {}

    def open_draft(self) -> JsonObject:
        draft = Draft(
            scope_id=SCOPE,
            draft_id=uid("draft"),
            base_revision=self.accepted,
            draft_revision=1,
            content_sha256=self.accepted,
            external_modified=False,
        )
        self.drafts[draft.draft_id] = draft
        return self.show_draft(draft)

    def show_draft(self, draft: Draft) -> JsonObject:
        return {**draft.model_dump(), "bundle": self.materials[draft.content_sha256]}

    def diff(self, draft: Draft) -> JsonObject:
        return self.ontology.compute_diff(
            self.materials[draft.base_revision], self.materials[draft.content_sha256]
        ).model_dump()

    def patch(self, draft: Draft, body: JsonObject) -> JsonObject:
        base = required(body, "base_revision")
        revision = body.get("expected_draft_revision")
        if type(revision) is not int:
            raise ValueError("Expected integer expected_draft_revision")
        if base != draft.base_revision or revision != draft.draft_revision or self.accepted != base:
            raise RevisionConflictError(
                "Draft or accepted revision changed",
                details={
                    "expected_revision": revision,
                    "actual_revision": draft.draft_revision,
                    "accepted_revision": self.accepted,
                },
            )
        bundle = body.get("bundle")
        if "patch" in body:
            if bundle is not None:
                raise ValueError("Supply either a replacement bundle or a unified diff")
            patch = UnifiedDiffPayload.model_validate(body["patch"])
            bundle = self.ontology.apply_patch(self.materials[draft.content_sha256], patch)
        if not isinstance(bundle, dict):
            raise ValueError("Expected a prompt bundle")
        issues = self.ontology.validate(bundle)
        if issues:
            raise ValueError(", ".join(issues))
        key = self.ontology.compute_digest(bundle)
        self.materials[key] = bundle
        updated = draft.model_copy(update={"content_sha256": key, "draft_revision": revision + 1})
        self.drafts[draft.draft_id] = updated
        return self.show_draft(updated)

    def preview(self, draft: Draft, body: JsonObject) -> JsonObject:
        evaluation = self.evals[required(body, "eval_run_id")]
        if (
            evaluation.candidate_digest != draft.content_sha256
            or self.accepted != draft.base_revision
        ):
            raise RevisionConflictError("Draft and evaluation must match the accepted base")
        ttl = body.get("ttl_seconds", 300)
        if type(ttl) is not int or not 1 <= ttl <= 3600:
            raise ValueError("Expected ttl_seconds between 1 and 3600")
        previous = self.commit.read(TARGET)
        diff = self.diff(draft)
        preview = ReleasePreview(
            preview_id=uid("preview"),
            scope_id=SCOPE,
            expires_at=self.clock() + timedelta(seconds=ttl),
            material_sha256=draft.content_sha256,
            base_revision=draft.base_revision,
            eval_run_id=evaluation.eval_run_id,
            eval_verdict=evaluation.verdict,
            eval_verdict_digest=evaluation_digest(evaluation),
            diff_digest=digest(str(diff["diff"]).encode()),
            target_uri=TARGET,
            target_pre_sha256=digest(previous or b""),
            requires_unverified_ack=evaluation.verdict in ("untrusted", "not_evaluated"),
        )
        self.previews[preview.preview_id] = PinnedPreview(preview, draft, previous)
        return {**preview.model_dump(mode="json"), "patch": diff}

    def publish(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if "release.publish" not in ctx.capabilities:
            raise HumanApprovalRequiredError("A human reviewer must approve publication")
        preview_id = required(body, "preview_id")
        if preview_id in self.published:
            return self.published[preview_id]
        pinned = self.previews[preview_id]
        preview = pinned.record
        if preview.expires_at <= self.clock():
            raise PreviewExpiredError("Create a new preview")
        if (
            self.accepted != preview.base_revision
            or self.drafts[pinned.draft.draft_id] != pinned.draft
        ):
            raise RevisionConflictError("Previewed revision changed")
        reason = required(body, "reason")
        ack = body.get("ack_unverified", False)
        if type(ack) is not bool:
            raise ValueError("Expected boolean ack_unverified")
        decision = self.policy.check_release(preview, self.evals[preview.eval_run_id], ack)
        if not decision.allowed:
            raise UnverifiedReleaseBlockedError(decision.reason)
        approval = ApprovalRecord(
            approval_id=uid("approval"),
            preview_id=preview_id,
            actor=ctx.actor,
            policy_version=self.policy.policy_version,
            approved_at=self.clock(),
            reason=reason,
            unverified_acknowledged_by=ctx.actor if preview.requires_unverified_ack else None,
        )
        entry = WritebackJournalEntry(
            journal_id=uid("journal"),
            preview_id=preview_id,
            approval_id=approval.approval_id,
            target_uri=TARGET,
            state="INTENT",
            pre_target_digest=preview.target_pre_sha256,
            post_target_digest=preview.material_sha256,
            observed_target_digest=None,
            updated_at=self.clock(),
        )
        self.journal[entry.journal_id] = entry
        try:
            applied = self.commit.apply_conditional(
                TARGET,
                preview.target_pre_sha256,
                self.ontology.serialize(self.materials[preview.material_sha256]),
            )
        except WritebackConflictHeldError:
            self.journal[entry.journal_id] = entry.model_copy(
                update={
                    "state": "CONFLICT_HELD",
                    "updated_at": self.clock(),
                    "observed_target_digest": self.commit.inspect_target(TARGET).digest,
                }
            )
            raise
        self.journal[entry.journal_id] = entry.model_copy(
            update={
                "state": "COMMITTED",
                "updated_at": self.clock(),
                "observed_target_digest": applied.post_digest,
            }
        )
        self.accepted = preview.material_sha256
        release = ReleaseRecord(
            release_id=uid("release"),
            revision_id=self.accepted,
            approval_id=approval.approval_id,
            journal_id=entry.journal_id,
        )
        self.releases[release.release_id] = pinned
        result: JsonObject = {**release.model_dump(), "approval": approval.model_dump(mode="json")}
        self.published[preview_id] = result
        return result

    def rollback_internal(self, req: InternalRollback) -> JsonObject:
        preview = self.releases[req.release_id].record
        if req.base_revision != self.accepted or preview.material_sha256 != self.accepted:
            raise RevisionConflictError("Accepted revision changed")
        self.accepted = preview.base_revision
        return {"kind": req.kind, "accepted_revision": self.accepted}

    def rollback(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        if "release.rollback" not in ctx.capabilities:
            raise HumanApprovalRequiredError("A human reviewer must approve rollback")
        if body.get("kind") == "internal_rollback":
            return self.rollback_internal(
                InternalRollback.model_validate({**body, "actor": ctx.actor})
            )
        req = ExternalRevert.model_validate({**body, "actor": ctx.actor})
        pinned = self.releases[req.release_id]
        if req.expected_target_digest != pinned.record.material_sha256:
            raise RevisionConflictError("Revert must bind the published material")
        return {"kind": req.kind, **self.commit.revert_external(req, pinned.previous).model_dump()}
