"""Host-owned verified development receipts keyed by frozen execution inputs."""

import sqlite3
from contextlib import closing
from pathlib import Path

from ancrel_rsi_evolution.models import CandidateEvaluation
from ancrel_rsi_kernel.storage import canonical, digest

from .policy import PINNED
from .tiers import PACKAGE, PRODUCTION


class BaselineReceipts:
    def __init__(self, path: Path, image: str) -> None:
        self.path = path
        self.config = digest(
            canonical(
                [
                    "solver-development-v1",
                    image,
                    PINNED,
                    PRODUCTION.model_dump(mode="json"),
                    [
                        digest((PACKAGE / name).read_bytes())
                        for name in ("runner_entry.py", "tiers.py", "cascade.py")
                    ],
                ]
            )
        )
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS baselines "
                "(binding TEXT PRIMARY KEY, result TEXT NOT NULL)"
            )

    def key(self, revision: str, artifact: str, seed: int) -> str:
        return digest(canonical([self.config, revision, artifact, seed]))

    def load(self, key: str) -> CandidateEvaluation | None:
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute("SELECT result FROM baselines WHERE binding=?", (key,)).fetchone()
        return CandidateEvaluation.model_validate_json(row[0]) if row else None

    def remember(self, key: str, result: CandidateEvaluation) -> None:
        if result.verdict != "passed" or tuple(
            (t.tier, t.trust_level, t.verdict) for t in result.tier_outcomes[:2]
        ) != (
            ("tier0_invariants", "verified", "passed"),
            ("tier1_dev_benchmark", "verified", "passed"),
        ):
            return
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "INSERT OR IGNORE INTO baselines VALUES (?,?)", (key, result.model_dump_json())
            )
