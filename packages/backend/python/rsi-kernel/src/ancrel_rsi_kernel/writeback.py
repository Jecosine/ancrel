"""Durable conditional write protocol. Only the INTENT owner may apply the target write."""

import sqlite3
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import datetime
from typing import Literal
from uuid import NAMESPACE_URL, uuid5

from .drafts import append_revision, head, revision
from .errors import (
    CapabilityUnauthorizedError,
    HumanApprovalRequiredError,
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
from .ports.commit import ApplyResult, CommitIdentity, bind_commit
from .storage import KernelDatabase, digest, file_lock, new_id, now, one


def _identity(
    entry: WritebackJournalEntry, ctx: CommandContext | None = None, *, reverting: bool = False
) -> CommitIdentity:
    return CommitIdentity(
        release_id=uuid5(NAMESPACE_URL, "ancrel:release:" + entry.journal_id).hex,
        preview_id=entry.preview_id,
        operation_id=ctx.command_id if ctx else None,
        trace_id=ctx.trace_id if ctx else None,
        reverting=reverting,
    )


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

    @contextmanager
    def owner(self, preview_id: str) -> Iterator[None]:
        # Unlike a timed lease, this fence cannot expire under a slow live adapter.
        # The OS releases it on process death, before recovery reads the target.
        with self.db.transaction() as db:
            one(db, "SELECT id FROM previews WHERE id=?", preview_id)
        locks = self.db.path.with_name(self.db.path.name + ".writeback-locks")
        locks.mkdir(mode=0o700, exist_ok=True)
        with file_lock(locks / digest(preview_id.encode())):
            yield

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
        artifact: ArtifactRef,
    ) -> WritebackJournalEntry:
        if artifact.sha256 != preview.material_sha256 or not artifact.complete:
            raise RevisionConflictError("Stored artifact differs from approved material")
        entry = WritebackJournalEntry(
            journal_id=new_id(),
            preview_id=preview.preview_id,
            approval_id=approval.approval_id,
            target_uri=preview.target_uri,
            state="INTENT",
            pre_target_digest=preview.target_pre_sha256,
            post_target_digest=artifact.sha256,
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
        changed = db.execute(
            "UPDATE journals SET record=?, pending=? WHERE id=? AND pending=1 "
            "AND json_extract(record,'$.state')=?",
            (updated.model_dump_json(), int(not finish), entry.journal_id, entry.state),
        )
        if changed.rowcount != 1:
            raise WritebackConflictHeldError("Journal reservation changed")
        return updated

    def _apply(
        self, entry: WritebackJournalEntry, material: bytes, ctx: CommandContext
    ) -> ReleaseRecord:
        try:
            with bind_commit(_identity(entry, ctx)):
                result = self.adapter.apply_conditional(
                    entry.target_uri, entry.pre_target_digest, material
                )
        except WritebackConflictHeldError:
            self._hold_if_diverged(entry, conflict=True)
            raise
        except RevisionConflictError:
            self._hold_if_diverged(entry)
            raise
        if result.post_digest != entry.post_target_digest or not self._verified(entry):
            self._hold_if_diverged(entry)
            raise WritebackConflictHeldError("External write requires reconciliation")
        with self.db.transaction(write=True) as db:
            self._transition(db, entry, "APPLIED", result.post_digest)
        _, receipt = self._settle(entry.preview_id, normal=True)
        if receipt is None:
            raise WritebackConflictHeldError("External target changed before release commit")
        return receipt

    def _verified(self, entry: WritebackJournalEntry, *, reverting: bool = False) -> bool:
        with bind_commit(_identity(entry, reverting=reverting)):
            expected = entry.pre_target_digest if reverting else entry.post_target_digest
            return self.adapter.verify_applied(entry.target_uri, expected)

    def _hold_if_diverged(self, entry: WritebackJournalEntry, *, conflict: bool = False) -> None:
        observed = self.adapter.inspect_target(entry.target_uri).digest
        if conflict or observed not in (entry.pre_target_digest, entry.post_target_digest):
            with self.db.transaction(write=True) as db:
                self._transition(db, entry, "CONFLICT_HELD", observed)

    def _settle(
        self, preview_id: str, *, normal: bool
    ) -> tuple[WritebackJournalEntry, ReleaseRecord | None]:
        with self.db.transaction() as db:
            row = one(db, "SELECT * FROM journals WHERE preview=?", preview_id)
            entry = WritebackJournalEntry.model_validate_json(row["record"])
            pending_revert = db.execute(
                "SELECT * FROM external_reverts WHERE journal=? AND state='intent'",
                (entry.journal_id,),
            ).fetchone()
        if row["receipt"]:
            if pending_revert:
                observed = self.adapter.inspect_target(entry.target_uri).digest
                self._finish_revert(entry, pending_revert["operation"], observed)
                entry = self.get(preview_id)
            return entry, ReleaseRecord.model_validate_json(row["receipt"])
        if entry.state in ("CONFLICT_HELD", "RECONCILED"):
            return entry, None

        observed = self.adapter.inspect_target(entry.target_uri).digest
        ref = ArtifactRef.model_validate_json(row["artifact"])
        applied = observed == entry.post_target_digest and self._verified(entry)
        if applied:
            self.artifacts.read(ref)
        with self.db.transaction(write=True) as db:
            if applied:
                preview = ReleasePreview.model_validate_json(
                    one(db, "SELECT record FROM previews WHERE id=?", preview_id)["record"]
                )
                accepted = append_revision(db, row["scope"], preview.base_revision, ref)
                receipt = ReleaseRecord(
                    release_id=_identity(entry).release_id,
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
        with self.db.transaction() as db:
            row = self._release(db, request.release_id)
        entry = WritebackJournalEntry.model_validate_json(row["record"])
        authorize(ctx, row["scope"], "release.revert_external")
        if request.actor != ctx.actor or not self.adapter.supports_external_revert:
            raise CapabilityUnauthorizedError("External revert is unavailable to this actor")
        if (
            request.target_uri != entry.target_uri
            or request.expected_target_digest != entry.post_target_digest
            or digest(previous_payload) != entry.pre_target_digest
        ):
            raise RevisionConflictError("External revert precondition failed")
        operation = ctx.idempotency_key or ctx.command_id
        with self.owner(entry.preview_id):
            with self.db.transaction() as db:
                prior = db.execute(
                    "SELECT state, actor FROM external_reverts WHERE journal=? AND operation=?",
                    (entry.journal_id, operation),
                ).fetchone()
            if prior is not None:
                if prior["actor"] != ctx.actor:
                    raise CapabilityUnauthorizedError("External revert operation actor mismatch")
                state = prior["state"]
                if state == "intent":
                    observed = self.adapter.inspect_target(entry.target_uri).digest
                    state = self._finish_revert(entry, operation, observed)
                if state == "reverted":
                    return ApplyResult(post_digest=entry.pre_target_digest)
                raise WritebackConflictHeldError("External revert did not complete")

            snapshot = self.adapter.inspect_target(entry.target_uri)
            if snapshot.version is None and snapshot.digest != entry.post_target_digest:
                raise RevisionConflictError("External revert target changed")
            with self.db.transaction(write=True) as db:
                try:
                    claim = db.execute(
                        "UPDATE journals SET pending=1 WHERE id=? AND pending=0",
                        (entry.journal_id,),
                    )
                except sqlite3.IntegrityError as exc:
                    raise RevisionConflictError("Scope or target has a pending write") from exc
                if claim.rowcount != 1:
                    raise RevisionConflictError("Release has a pending write")
                db.execute(
                    "INSERT INTO external_reverts VALUES (?,?,?,'intent',NULL)",
                    (entry.journal_id, operation, ctx.actor),
                )

            try:
                with bind_commit(_identity(entry, ctx, reverting=True)):
                    result = self.adapter.revert_external(request, previous_payload)
            except WritebackConflictHeldError:
                observed = self.adapter.inspect_target(entry.target_uri).digest
                self._finish_revert(entry, operation, observed, conflict=True)
                raise
            except RevisionConflictError:
                observed = self.adapter.inspect_target(entry.target_uri).digest
                self._finish_revert(entry, operation, observed)
                raise
            observed = self.adapter.inspect_target(entry.target_uri).digest
            state = self._finish_revert(entry, operation, observed)
            if state != "reverted" or result.post_digest != observed:
                raise WritebackConflictHeldError("External revert could not be verified")
            return result

    def _finish_revert(
        self, entry: WritebackJournalEntry, operation: str, observed: str, *, conflict: bool = False
    ) -> str:
        state = "conflict_held"
        if (
            not conflict
            and observed == entry.pre_target_digest
            and self._verified(entry, reverting=True)
        ):
            state = "reverted"
        elif not conflict and observed == entry.post_target_digest and self._verified(entry):
            state = "failed"
        with self.db.transaction(write=True) as db:
            settled = db.execute(
                "UPDATE external_reverts SET state=?, observed=? "
                "WHERE journal=? AND operation=? AND state='intent'",
                (state, observed, entry.journal_id, operation),
            )
            if settled.rowcount != 1:
                raise WritebackConflictHeldError("External revert reservation changed")
            if state == "conflict_held":
                self._transition(db, entry, "CONFLICT_HELD", observed)
            else:
                db.execute(
                    "UPDATE journals SET pending=0 WHERE id=? AND pending=1", (entry.journal_id,)
                )
        return state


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
        settled = []
        for key in ids:
            with self.journal.owner(key):
                settled.append(self.journal._settle(key, normal=False)[0])
        return settled
