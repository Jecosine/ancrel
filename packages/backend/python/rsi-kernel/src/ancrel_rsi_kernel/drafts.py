"""CAS-protected ontology drafts and immutable accepted revision history."""

import sqlite3
from pathlib import Path

from ancrel_task_runtime.models import JsonObject

from .artifacts import assert_baseline_eligible, atomic_write
from .errors import ExternalDraftModifiedError, RevisionConflictError
from .models import ArtifactRef, Draft, DraftChange, OntologyRevision
from .ports import ArtifactStore, OntologyAdapter
from .storage import InvalidRequestError, KernelDatabase, digest, new_id, now, one


def revision(db: sqlite3.Connection, revision_id: str) -> OntologyRevision:
    return OntologyRevision.model_validate_json(
        one(db, "SELECT record FROM revisions WHERE id=?", revision_id)["record"]
    )


def head(db: sqlite3.Connection, scope: str) -> str:
    return str(one(db, "SELECT head FROM scopes WHERE scope=?", scope)["head"])


def append_revision(
    db: sqlite3.Connection, scope: str, parent: str | None, ref: ArtifactRef
) -> OntologyRevision:
    assert_baseline_eligible(ref)
    record = OntologyRevision(
        scope_id=scope, revision_id=new_id(), parent_revision=parent, artifact=ref, created_at=now()
    )
    if parent is None:
        if db.execute("SELECT 1 FROM scopes WHERE scope=?", (scope,)).fetchone():
            raise RevisionConflictError("Scope already has a baseline")
        db.execute("INSERT INTO scopes VALUES (?,?)", (scope, record.revision_id))
    elif (
        db.execute(
            "UPDATE scopes SET head=? WHERE scope=? AND head=?", (record.revision_id, scope, parent)
        ).rowcount
        != 1
    ):
        raise RevisionConflictError("Accepted revision has changed")
    db.execute("INSERT INTO revisions VALUES (?,?)", (record.revision_id, record.model_dump_json()))
    return record


class DraftStore:
    """Each managed workspace contains the adapter's serialized document at material."""

    def __init__(
        self,
        db: KernelDatabase,
        artifacts: ArtifactStore,
        adapter: OntologyAdapter,
        workspace: Path,
    ) -> None:
        self.db = db
        self.artifacts = artifacts
        self.adapter = adapter
        self.workspace = workspace.resolve()
        self.workspace.mkdir(parents=True, exist_ok=True)

    def _validate(self, candidate: JsonObject) -> bytes:
        issues = self.adapter.validate(candidate)
        if issues:
            raise InvalidRequestError(
                "Invalid ontology material", details={"violations": list(issues)}
            )
        data = self.adapter.serialize(candidate)
        if self.adapter.compute_digest(candidate) != digest(data):
            raise InvalidRequestError("Ontology digest does not match the serialized material")
        return data

    def initialize(self, scope_id: str, candidate: JsonObject) -> OntologyRevision:
        data = self._validate(candidate)
        with self.db.transaction(write=True) as db:
            return append_revision(db, scope_id, None, self.artifacts.put(data))

    def accepted(self, scope_id: str) -> OntologyRevision:
        with self.db.transaction() as db:
            return revision(db, head(db, scope_id))

    def open(self, scope_id: str, base_revision: str) -> Draft:
        with self.db.transaction(write=True) as db:
            base = revision(db, base_revision)
            if base.scope_id != scope_id:
                raise RevisionConflictError("Revision belongs to another scope")
            assert_baseline_eligible(base.artifact)
            data = self.artifacts.read(base.artifact)
            record = Draft(
                scope_id=scope_id,
                draft_id=new_id(),
                base_revision=base_revision,
                draft_revision=1,
                content_sha256=digest(data),
                external_modified=False,
            )
            folder = self.workspace / record.draft_id
            folder.mkdir()
            atomic_write(folder / "material", data)
            db.execute(
                "INSERT INTO drafts VALUES (?,?,?,NULL)",
                (record.draft_id, record.model_dump_json(), data),
            )
            return record

    def get(self, draft_id: str) -> Draft:
        with self.db.transaction() as db:
            return Draft.model_validate_json(
                one(db, "SELECT record FROM drafts WHERE id=?", draft_id)["record"]
            )

    def material(self, draft_id: str) -> bytes:
        with self.db.transaction() as db:
            return bytes(one(db, "SELECT material FROM drafts WHERE id=?", draft_id)["material"])

    def update(
        self,
        draft_id: str,
        candidate: JsonObject,
        *,
        base_revision: str | None = None,
        expected_draft_revision: int | None = None,
    ) -> tuple[Draft, DraftChange]:
        if not base_revision or type(expected_draft_revision) is not int:
            raise InvalidRequestError("base_revision and expected_draft_revision are required")
        with self.db.transaction(write=True) as db:
            row = one(db, "SELECT * FROM drafts WHERE id=?", draft_id)
            draft = Draft.model_validate_json(row["record"])
            if (base_revision, expected_draft_revision) != (
                draft.base_revision,
                draft.draft_revision,
            ):
                raise RevisionConflictError("Draft or base revision has changed")
            folder = self.workspace / draft.draft_id
            path = folder / "material"

            def audit(staged: Path | None = None) -> None:
                expected_files = {path} if staged is None else {path, staged}
                if (
                    draft.external_modified
                    or folder.is_symlink()
                    or not folder.is_dir()
                    or set(folder.iterdir()) != expected_files
                    or path.is_symlink()
                    or not path.is_file()
                    or digest(path.read_bytes()) != draft.content_sha256
                ):
                    raise ExternalDraftModifiedError("Workspace has an external edit")

            try:
                audit()
                data = self._validate(candidate)
                patch = self.adapter.compute_diff(
                    self.adapter.deserialize(row["material"]), candidate
                )
                change = DraftChange(
                    draft_id=draft_id,
                    base_revision=base_revision,
                    expected_draft_revision=expected_draft_revision,
                    patch=patch,
                )
                updated = draft.model_copy(
                    update={
                        "draft_revision": draft.draft_revision + 1,
                        "content_sha256": digest(data),
                    }
                )
                atomic_write(path, data, before_replace=audit)
                db.execute(
                    "UPDATE drafts SET record=?, material=?, change=? WHERE id=?",
                    (updated.model_dump_json(), data, change.model_dump_json(), draft_id),
                )
                return updated, change
            except ExternalDraftModifiedError:
                held = draft.model_copy(update={"external_modified": True})
                db.execute(
                    "UPDATE drafts SET record=? WHERE id=?", (held.model_dump_json(), draft_id)
                )
        # Commit the audit flag before surfacing the conflict.
        raise ExternalDraftModifiedError(
            "Workspace has an external edit", details={"draft_id": draft_id}
        )
