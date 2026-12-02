"""Durable conditional write protocol. Only the INTENT owner may apply the target write."""

import sqlite3
from collections.abc import Callable
from datetime import datetime
from typing import Literal

from .drafts import append_revision, head, revision
from .errors import (
    CapabilityUnauthorizedError,
    HumanApprovalRequiredError,
    PreviewExpiredError,
    RevisionConflictError,
    WritebackConflictHeldError,
)
from .models import (
    ApprovalRecord,
    ArtifactRef,
    CommandContext,
    ExternalRevert,
    InternalRollback,
    OntologyRevision,
    ReleasePreview,
    ReleaseRecord,
    WritebackJournalEntry,
)
from .ports import ArtifactStore, CommitAdapter
from .ports.commit import ApplyResult
from .storage import KernelDatabase, digest, new_id, now, one


def authorize(ctx: CommandContext, scope: str, capability: str) -> None:
    if ctx.scope_id != scope or capability not in ctx.capabilities:
        raise CapabilityUnauthorizedError("Missing scope or release capability")
    if "human" not in ctx.capabilities or ctx.actor.startswith("agent:"):
        raise HumanApprovalRequiredError("An authenticated human must authorize this operation")


class WritebackJournal:
    def __init__(
        self,
        db: KernelDatabase,
        artifacts: ArtifactStore,
        adapter: CommitAdapter,
        clock: Callable[[], datetime] = now,
    ) -> None:
        self.db = db
        self.artifacts = artifacts
        self.adapter = adapter
        self.clock = clock

    def get(self, preview_id: str) -> WritebackJournalEntry:
        with self.db.transaction() as db:
            return WritebackJournalEntry.model_validate_json(
                one(db, "SELECT record FROM journals WHERE preview=?", preview_id)["record"]
            )

    def approval(self, preview_id: str) -> ApprovalRecord:
        with self.db.transaction() as db:
            return ApprovalRecord.model_validate_json(
                one(db, "SELECT approval FROM journals WHERE preview=?", preview_id)["approval"]
            )

    def _intent(
        self,
        db: sqlite3.Connection,
        preview: ReleasePreview,
        approval: ApprovalRecord,
        material: bytes,
    ) -> WritebackJournalEntry:
        parent = revision(db, preview.base_revision)
        artifact = self.artifacts.put(material, parent.artifact.artifact_id)
        entry = WritebackJournalEntry(
            journal_id=new_id(),
            preview_id=preview.preview_id,
            approval_id=approval.approval_id,
            target_uri=preview.target_uri,
            state="INTENT",
            pre_target_digest=preview.target_pre_sha256,
            post_target_digest=digest(material),
            observed_target_digest=None,
            updated_at=self.clock(),
        )
        try:
            db.execute(
                "INSERT INTO journals VALUES (?,?,?,?,1,?,?,?,NULL)",
                (
                    entry.journal_id,
                    entry.preview_id,
                    preview.scope_id,
                    entry.target_uri,
                    entry.model_dump_json(),
                    approval.model_dump_json(),
                    artifact.model_dump_json(),
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise WritebackConflictHeldError(
                "A write already reserves the scope or target"
            ) from exc
        return entry

    def _transition(
        self,
        db: sqlite3.Connection,
        entry: WritebackJournalEntry,
        state: Literal["APPLIED", "COMMITTED", "RECONCILED", "CONFLICT_HELD"],
        observed: str,
        *,
        finish: bool = False,
    ) -> WritebackJournalEntry:
        updated = entry.model_copy(
            update={"state": state, "observed_target_digest": observed, "updated_at": self.clock()}
        )
        db.execute(
            "UPDATE journals SET record=?, pending=? WHERE id=?",
            (updated.model_dump_json(), int(not finish), entry.journal_id),
        )
        return updated

    def _apply(self, preview: ReleasePreview, material: bytes) -> ReleaseRecord:
        with self.db.transaction(write=True) as db:
            row = one(db, "SELECT * FROM journals WHERE preview=?", preview.preview_id)
            entry = WritebackJournalEntry.model_validate_json(row["record"])
            if row["receipt"]:
                return ReleaseRecord.model_validate_json(row["receipt"])
            if entry.state != "INTENT":
                raise WritebackConflictHeldError("Intent already settled or held")
            if self.clock() >= preview.expires_at:
                raise PreviewExpiredError("Preview expired before target write")
            result = self.adapter.apply_conditional(
                entry.target_uri, entry.pre_target_digest, material
            )
            if result.post_digest != entry.post_target_digest or not self.adapter.verify_applied(
                entry.target_uri, entry.post_target_digest
            ):
                raise WritebackConflictHeldError("External write requires reconciliation")
            self._transition(db, entry, "APPLIED", result.post_digest)
        _, receipt = self._settle(preview.preview_id, normal=True)
        if receipt is None:
            raise WritebackConflictHeldError("External target changed before release commit")
        return receipt

    def _settle(
        self, preview_id: str, *, normal: bool
    ) -> tuple[WritebackJournalEntry, ReleaseRecord | None]:
        with self.db.transaction(write=True) as db:
            row = one(db, "SELECT * FROM journals WHERE preview=?", preview_id)
            entry = WritebackJournalEntry.model_validate_json(row["record"])
            if row["receipt"]:
                return entry, ReleaseRecord.model_validate_json(row["receipt"])
            if entry.state in ("CONFLICT_HELD", "RECONCILED"):
                return entry, None
            observed = self.adapter.inspect_target(entry.target_uri).digest
            if observed == entry.post_target_digest:
                preview = ReleasePreview.model_validate_json(
                    one(db, "SELECT record FROM previews WHERE id=?", preview_id)["record"]
                )
                ref = ArtifactRef.model_validate_json(row["artifact"])
                # Verify the durable candidate before advancing the internal head.
                self.artifacts.read(ref)
                accepted = append_revision(db, row["scope"], preview.base_revision, ref)
                receipt = ReleaseRecord(
                    release_id=new_id(),
                    revision_id=accepted.revision_id,
                    approval_id=entry.approval_id,
                    journal_id=entry.journal_id,
                )
                db.execute(
                    "UPDATE journals SET receipt=? WHERE id=?",
                    (receipt.model_dump_json(), entry.journal_id),
                )
                updated = self._transition(
                    db, entry, "COMMITTED" if normal else "RECONCILED", observed, finish=True
                )
                return updated, receipt
            if observed == entry.pre_target_digest and entry.state == "INTENT":
                return self._transition(db, entry, "RECONCILED", observed, finish=True), None
            return self._transition(db, entry, "CONFLICT_HELD", observed), None

    @staticmethod
    def _release(db: sqlite3.Connection, release_id: str) -> sqlite3.Row:
        return one(
            db, "SELECT * FROM journals WHERE json_extract(receipt,'$.release_id')=?", release_id
        )

    def rollback_internal(self, request: InternalRollback, ctx: CommandContext) -> OntologyRevision:
        with self.db.transaction(write=True) as db:
            row = self._release(db, request.release_id)
            scope = str(row["scope"])
            authorize(ctx, scope, "release.rollback_internal")
            if request.actor != ctx.actor:
                raise CapabilityUnauthorizedError("Rollback actor mismatch")
            if (
                head(db, scope) != request.base_revision
                or db.execute(
                    "SELECT 1 FROM journals WHERE scope=? AND pending=1", (scope,)
                ).fetchone()
            ):
                raise RevisionConflictError("Scope changed or has a pending release")
            release = ReleaseRecord.model_validate_json(row["receipt"])
            parent = revision(db, release.revision_id).parent_revision
            assert parent is not None
            previous = revision(db, parent).artifact
            self.artifacts.read(previous)
            return append_revision(db, scope, request.base_revision, previous)

    def revert_external(
        self, request: ExternalRevert, previous_payload: bytes, ctx: CommandContext
    ) -> ApplyResult:
        with self.db.transaction(write=True) as db:
            row = self._release(db, request.release_id)
            entry = WritebackJournalEntry.model_validate_json(row["record"])
            authorize(ctx, row["scope"], "release.revert_external")
            if request.actor != ctx.actor or not self.adapter.supports_external_revert:
                raise CapabilityUnauthorizedError("External revert is unavailable to this actor")
            if (
                request.target_uri != entry.target_uri
                or request.expected_target_digest != entry.post_target_digest
                or digest(previous_payload) != entry.pre_target_digest
                or self.adapter.inspect_target(entry.target_uri).digest != entry.post_target_digest
                or db.execute(
                    "SELECT 1 FROM journals WHERE target=? AND pending=1", (entry.target_uri,)
                ).fetchone()
            ):
                raise RevisionConflictError("External revert precondition failed")
            return self.adapter.revert_external(request, previous_payload)


class WritebackReconciler:
    def __init__(self, journal: WritebackJournal) -> None:
        self.journal = journal

    def reconcile(self, preview_id: str | None = None) -> list[WritebackJournalEntry]:
        if preview_id is None:
            with self.journal.db.transaction() as db:
                ids = [
                    r["preview"]
                    for r in db.execute(
                        "SELECT preview FROM journals WHERE pending=1 ORDER BY rowid"
                    )
                ]
        else:
            ids = [preview_id]
        return [self.journal._settle(key, normal=False)[0] for key in ids]
