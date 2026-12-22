"""Single-writer SQLite WAL store, v0.9 lease predicate, and read-only replay reader."""

from __future__ import annotations

import sqlite3
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

from ancrel_task_runtime.models import JsonObject, RunLease, Sha256
from ancrel_task_runtime.sqlite_store import stamp

from ._schema import migrate_workflow_schema
from .errors import (
    CompositionError,
    IdempotencyDriftError,
    LeaseValidationError,
    ResearchWorkflowError,
)
from .models import RunPin, canonical_json, digest_value, format_utc

EXPECTED_TASK_COLS = frozenset({"task_id", "scope_id", "task_type", "status", "active_run_id"})
EXPECTED_RUN_COLS = frozenset(
    {"run_id", "task_id", "status", "lease_owner", "fence", "lease_expires_at"}
)


def utcnow() -> datetime:
    return datetime.now(UTC)


def configure_connection(conn: sqlite3.Connection, *, readonly: bool = False) -> None:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    if readonly:
        conn.execute("PRAGMA query_only = ON")
    else:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = FULL")


def verify_task_runtime_profile(conn: sqlite3.Connection) -> None:
    """Startup check that task-runtime v0.9 lease tables/columns match our isolated read adapter."""
    task_cols = {row[1] for row in conn.execute("PRAGMA table_info(tasks)").fetchall()}
    run_cols = {row[1] for row in conn.execute("PRAGMA table_info(runs)").fetchall()}
    if not EXPECTED_TASK_COLS.issubset(task_cols):
        missing = sorted(EXPECTED_TASK_COLS - task_cols)
        raise CompositionError(
            f"Unsupported task-runtime tasks table profile; missing columns: {missing}",
            reason="ERR_UNSUPPORTED_TASK_SCHEMA",
        )
    if not EXPECTED_RUN_COLS.issubset(run_cols):
        missing = sorted(EXPECTED_RUN_COLS - run_cols)
        raise CompositionError(
            f"Unsupported task-runtime runs table profile; missing columns: {missing}",
            reason="ERR_UNSUPPORTED_TASK_SCHEMA",
        )


class WorkflowStore:
    """Workflow-owned single-writer connection over tasks.sqlite3 plus read-only replay reader."""

    def __init__(
        self,
        db_path: Path,
        *,
        clock: Callable[[], datetime] = utcnow,
    ) -> None:
        self.db_path = db_path
        self.clock = clock
        self._conn: sqlite3.Connection | None = None

    def open(self) -> None:
        if self._conn is not None:
            return
        conn = sqlite3.connect(self.db_path, isolation_level=None, check_same_thread=False)
        configure_connection(conn, readonly=False)
        self._conn = conn

    def close(self) -> None:
        if self._conn is not None:
            self._conn.close()
            self._conn = None

    @property
    def conn(self) -> sqlite3.Connection:
        if self._conn is None:
            self.open()
        assert self._conn is not None
        return self._conn

    def migrate(self, *, check_task_runtime: bool = True) -> None:
        if check_task_runtime:
            verify_task_runtime_profile(self.conn)
        migrate_workflow_schema(self.conn, format_utc(self.clock()))

    @contextmanager
    def write_tx(self) -> Iterator[tuple[sqlite3.Connection, datetime]]:
        """Acquire BEGIN IMMEDIATE lock, capture UTC now *after* lock, and commit/rollback."""
        conn = self.conn
        conn.execute("BEGIN IMMEDIATE")
        now = self.clock().astimezone(UTC)
        try:
            yield conn, now
            conn.execute("COMMIT")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise

    @contextmanager
    def readonly_tx(self) -> Iterator[sqlite3.Connection]:
        """Separate query_only read-only connection using SQLite URI mode=ro."""
        uri = f"file:{self.db_path.resolve().as_posix()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, isolation_level=None)
        try:
            configure_connection(conn, readonly=True)
            conn.execute("BEGIN")
            yield conn
        finally:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            conn.close()

    # ---------- v0.9 task-runtime isolated lease predicate (SPI §3B) ----------

    @staticmethod
    def assert_lease(
        conn: sqlite3.Connection,
        *,
        lease: RunLease,
        scope_id: str,
        expected_task_type: str,
        lock_digest: Sha256,
        now: datetime,
    ) -> None:
        """Verify live task/run lease and matching wf_run_pin inside the writer transaction."""
        now_stamp = stamp(now)
        row = conn.execute(
            """
            SELECT 1 FROM tasks AS t
            JOIN runs AS r ON r.task_id = t.task_id AND r.run_id = t.active_run_id
            JOIN wf_run_pin AS p ON p.run_id = r.run_id AND p.task_id = t.task_id
            WHERE t.task_id = ? AND t.scope_id = ? AND t.task_type = ?
              AND r.run_id = ? AND r.lease_owner = ? AND r.fence = ?
              AND t.status = 'running' AND r.status = 'running'
              AND r.lease_expires_at IS NOT NULL AND r.lease_expires_at > ?
              AND p.lock_digest = ?
            """,
            (
                lease.task_id,
                scope_id,
                expected_task_type,
                lease.run_id,
                lease.lease_owner,
                lease.fence,
                now_stamp,
                lock_digest,
            ),
        ).fetchone()
        if row is None:
            raise LeaseValidationError(
                f"Lease check failed for task={lease.task_id} "
                f"run={lease.run_id} fence={lease.fence}"
            )

    @staticmethod
    def insert_run_pin(conn: sqlite3.Connection, pin: RunPin) -> bool:
        """Insert immutable RunPin. Identical replay returns False; drift raises error."""
        existing = conn.execute(
            "SELECT task_id, scope_id, manifest_digest, lock_digest "
            "FROM wf_run_pin WHERE run_id = ?",
            (pin.run_id,),
        ).fetchone()
        if existing is not None:
            if (
                existing["task_id"] == pin.task_id
                and existing["scope_id"] == pin.scope_id
                and existing["manifest_digest"] == pin.manifest_digest
                and existing["lock_digest"] == pin.lock_digest
            ):
                return False
            raise CompositionError(
                f"RunPin drift detected for run_id={pin.run_id}",
                reason="ERR_LOCK_DIGEST_MISMATCH",
            )
        conn.execute(
            """
            INSERT INTO wf_run_pin (
                run_id, task_id, scope_id, manifest_digest, lock_digest, pinned_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                pin.run_id,
                pin.task_id,
                pin.scope_id,
                pin.manifest_digest,
                pin.lock_digest,
                pin.pinned_at,
            ),
        )
        return True

    # ---------- Snapshots, Events, Commands ----------

    @staticmethod
    def put_snapshot(
        conn: sqlite3.Connection,
        *,
        scope_id: str,
        kind: str,
        body: object,
        created_at: str,
        digest_override: Sha256 | None = None,
    ) -> Sha256:
        body_json = canonical_json(body)
        d = digest_override or digest_value(body)
        existing = conn.execute(
            "SELECT scope_id, kind, body_json FROM wf_snapshot WHERE digest = ?",
            (d,),
        ).fetchone()
        if existing is not None:
            if existing["scope_id"] != scope_id:
                raise ResearchWorkflowError(
                    f"Snapshot {d} belongs to a different scope",
                    reason="ERR_SCOPE_MISMATCH",
                )
            return d
        conn.execute(
            "INSERT INTO wf_snapshot (digest, scope_id, kind, body_json, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (d, scope_id, kind, body_json, created_at),
        )
        return d

    @staticmethod
    def append_event(
        conn: sqlite3.Connection,
        *,
        root_id: str,
        branch_id: str | None,
        run_id: str | None,
        pause_generation: int,
        lock_digest: Sha256 | None,
        actor: str,
        event_type: str,
        payload: JsonObject,
        created_at: str,
    ) -> int:
        row = conn.execute(
            "SELECT next_seq FROM wf_root WHERE root_id = ?",
            (root_id,),
        ).fetchone()
        if row is None:
            raise ResearchWorkflowError(f"Unknown root_id: {root_id}", reason="ERR_NOT_FOUND")
        seq = int(row["next_seq"])
        conn.execute(
            "UPDATE wf_root SET next_seq = ?, updated_at = ? WHERE root_id = ? AND next_seq = ?",
            (seq + 1, created_at, root_id, seq),
        )
        conn.execute(
            """
            INSERT INTO wf_event (
                root_id, seq, branch_id, run_id, pause_generation, lock_digest,
                actor, event_type, payload_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                root_id,
                seq,
                branch_id,
                run_id,
                pause_generation,
                lock_digest,
                actor,
                event_type,
                canonical_json(payload),
                created_at,
            ),
        )
        return seq

    @staticmethod
    def lookup_command(
        conn: sqlite3.Connection,
        *,
        scope_id: str,
        verb: str,
        idempotency_key: str,
        actor: str,
        request_digest: Sha256,
    ) -> tuple[str, int | None] | None:
        row = conn.execute(
            """
            SELECT actor, request_digest, response_json, event_seq
            FROM wf_command
            WHERE scope_id = ? AND verb = ? AND idempotency_key = ?
            """,
            (scope_id, verb, idempotency_key),
        ).fetchone()
        if row is None:
            return None
        if row["actor"] != actor or row["request_digest"] != request_digest:
            raise IdempotencyDriftError(
                f"Idempotency key {idempotency_key!r} reused with drifted actor or payload"
            )
        return str(row["response_json"]), row["event_seq"]

    @staticmethod
    def record_command(
        conn: sqlite3.Connection,
        *,
        scope_id: str,
        verb: str,
        idempotency_key: str,
        actor: str,
        request_digest: Sha256,
        response: JsonObject,
        event_seq: int | None,
        created_at: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO wf_command (
                scope_id, verb, idempotency_key, actor, request_digest, response_json,
                event_seq, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                scope_id,
                verb,
                idempotency_key,
                actor,
                request_digest,
                canonical_json(response),
                event_seq,
                created_at,
            ),
        )

    @staticmethod
    def add_dependency(
        conn: sqlite3.Connection,
        *,
        scope_id: str,
        upstream_digest: Sha256,
        downstream_digest: Sha256,
    ) -> None:
        if upstream_digest == downstream_digest:
            raise ResearchWorkflowError("Self-cycle in dependency graph", reason="ERR_CYCLE")
        # Reject cycles: ensure upstream is not reachable from downstream
        cycle = conn.execute(
            """
            WITH RECURSIVE reach(d) AS (
                SELECT ?
                UNION
                SELECT e.downstream_digest FROM wf_dependency AS e
                JOIN reach AS r ON e.upstream_digest = r.d
                WHERE e.scope_id = ?
            )
            SELECT 1 FROM reach WHERE d = ? LIMIT 1
            """,
            (downstream_digest, scope_id, upstream_digest),
        ).fetchone()
        if cycle is not None:
            raise ResearchWorkflowError(
                f"Dependency cycle rejected: {upstream_digest} -> {downstream_digest}",
                reason="ERR_CYCLE",
            )
        conn.execute(
            """
            INSERT OR IGNORE INTO wf_dependency (scope_id, upstream_digest, downstream_digest)
            VALUES (?, ?, ?)
            """,
            (scope_id, upstream_digest, downstream_digest),
        )

    @staticmethod
    def affected_descendants(
        conn: sqlite3.Connection,
        *,
        scope_id: str,
        seed_digest: Sha256,
    ) -> list[str]:
        rows = conn.execute(
            """
            WITH RECURSIVE affected(d) AS (
                SELECT ?
                UNION
                SELECT e.downstream_digest FROM wf_dependency AS e
                JOIN affected AS a ON e.upstream_digest = a.d
                WHERE e.scope_id = ?
            )
            SELECT d FROM affected
            """,
            (seed_digest, scope_id),
        ).fetchall()
        return [str(r["d"]) for r in rows]
