"""Immutable publication blobs. The journal's accepted revision selects the active solver."""

from ancrel_rsi_kernel.errors import RevisionConflictError
from ancrel_rsi_kernel.models import ExternalRevert
from ancrel_rsi_kernel.ports.commit import ApplyResult, TargetSnapshot
from ancrel_rsi_kernel.storage import InvalidRequestError, KernelDatabase, digest


class PublishedBundles:
    supports_external_revert = False

    def __init__(self, db: KernelDatabase) -> None:
        self.db = db
        with db.transaction(write=True) as con:
            con.execute(
                "CREATE TABLE IF NOT EXISTS published_bundles "
                "(uri TEXT PRIMARY KEY, material BLOB NOT NULL)"
            )

    def inspect_target(self, uri: str) -> TargetSnapshot:
        with self.db.transaction() as db:
            row = db.execute(
                "SELECT material FROM published_bundles WHERE uri=?", (uri,)
            ).fetchone()
        return TargetSnapshot(digest=digest(row[0] if row else b""))

    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        sha = digest(payload)
        if uri != "solver-bundle/" + sha:
            raise InvalidRequestError("Publication URI must match the frozen material")
        with self.db.transaction(write=True) as db:
            row = db.execute(
                "SELECT material FROM published_bundles WHERE uri=?", (uri,)
            ).fetchone()
            if digest(row[0] if row else b"") != expected_digest:
                raise RevisionConflictError("Publication target changed")
            db.execute("INSERT OR IGNORE INTO published_bundles VALUES (?,?)", (uri, payload))
        return ApplyResult(post_digest=sha)

    def verify_applied(self, uri: str, expected_post_digest: str) -> bool:
        return self.inspect_target(uri).digest == expected_post_digest

    def revert_external(self, request: ExternalRevert, previous_payload: bytes) -> ApplyResult:
        raise InvalidRequestError("Published bundles are immutable. Revert the accepted revision.")
