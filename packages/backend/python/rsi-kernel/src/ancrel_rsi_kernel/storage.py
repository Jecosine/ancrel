"""Local SQLite state shared by draft, release and command services."""

import hashlib
import json
import sqlite3
import sys
from collections.abc import Iterator
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from .errors import KernelError

if sys.platform == "win32":
    import msvcrt
else:
    import fcntl


@contextmanager
def file_lock(path: Path) -> Iterator[None]:
    """A local process-lifetime fence, automatically released on process death."""
    with path.open("ab") as lock:
        if sys.platform == "win32":
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            fcntl.flock(lock, fcntl.LOCK_EX)
        yield


class InvalidRequestError(KernelError):
    code = "VALIDATION_ERROR"
    http_status = 422


class RecordNotFoundError(KernelError):
    code = "NOT_FOUND"
    http_status = 404


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def canonical(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def now() -> datetime:
    return datetime.now(UTC)


def new_id() -> str:
    return uuid4().hex


def one(db: sqlite3.Connection, query: str, *args: object) -> sqlite3.Row:
    row: sqlite3.Row | None = db.execute(query, args).fetchone()
    if row is None:
        raise RecordNotFoundError("Record does not exist")
    return row


class KernelDatabase:
    """Construct once at host startup on a local filesystem."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.migrate()

    def migrate(self) -> None:
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS scopes (scope TEXT PRIMARY KEY, head TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS revisions (id TEXT PRIMARY KEY, record TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS drafts (
                    id TEXT PRIMARY KEY, record TEXT NOT NULL, material BLOB NOT NULL,
                    change TEXT
                );
                CREATE TABLE IF NOT EXISTS previews (
                    id TEXT PRIMARY KEY, record TEXT NOT NULL, evaluation TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS journals (
                    id TEXT PRIMARY KEY, preview TEXT UNIQUE NOT NULL, scope TEXT NOT NULL,
                    target TEXT NOT NULL, pending INTEGER NOT NULL, record TEXT NOT NULL,
                    approval TEXT NOT NULL, artifact TEXT NOT NULL, receipt TEXT
                );
                CREATE UNIQUE INDEX IF NOT EXISTS pending_scope ON journals(scope) WHERE pending=1;
                CREATE UNIQUE INDEX IF NOT EXISTS pending_target ON journals(target)
                    WHERE pending=1;
                CREATE TABLE IF NOT EXISTS external_reverts (
                    journal TEXT NOT NULL, operation TEXT NOT NULL, actor TEXT NOT NULL,
                    state TEXT NOT NULL, observed TEXT, PRIMARY KEY(journal,operation)
                );
                CREATE TABLE IF NOT EXISTS decisions (
                    id TEXT PRIMARY KEY, record TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS commands (
                    scope TEXT, endpoint TEXT, key TEXT, digest TEXT NOT NULL, result TEXT,
                    PRIMARY KEY(scope,endpoint,key)
                );
                CREATE TABLE IF NOT EXISTS agent_sessions (
                    session_id TEXT PRIMARY KEY, state TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS agent_operations (
                    session_id TEXT NOT NULL REFERENCES agent_sessions(session_id),
                    operation_id TEXT NOT NULL, payload_digest TEXT NOT NULL,
                    PRIMARY KEY(session_id,operation_id)
                );
                CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY, record TEXT NOT NULL);
            """)

    @contextmanager
    def transaction(self, *, write: bool = False) -> Iterator[sqlite3.Connection]:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
