"""Quota-limited, aggregate-only access to a sealed JSONL window."""

import asyncio
import json
import math
import os
import random
import sqlite3
import stat
import sys
from contextlib import closing
from pathlib import Path
from statistics import fmean
from typing import Literal

from pydantic import TypeAdapter

from .errors import HoldoutQueryLimitExceededError
from .models import HoldoutResult, ObjectiveAxis, PairedConfidenceInterval

Direction = Literal["maximize", "minimize"]


def _wilson(p: float, n: int) -> tuple[float, float]:
    z = 1.959963984540054
    denominator = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denominator
    margin = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denominator
    return max(0.0, center - margin), min(1.0, center + margin)


def _bootstrap(values: list[float], seed: int) -> tuple[float, float]:
    if min(values) == max(values):
        return values[0], values[0]
    rng = random.Random(seed)
    samples = sorted(fmean(rng.choices(values, k=len(values))) for _ in range(2000))
    return samples[49], samples[1950]


def _read_only(path: Path, *, directory: bool = False) -> None:
    mode = path.lstat().st_mode
    expected = stat.S_ISDIR(mode) if directory else stat.S_ISREG(mode)
    if not expected or mode & 0o222:
        raise ValueError("Invalid sealed window permissions")


def _score_window(
    directory: Path, window: str, digests: tuple[str, ...], artifact_uri: str, scorer: Path | None
) -> tuple[list[list[float]], list[str]]:
    # Trusted code and sealed rows stay inside the adjudicator. Candidate code is never loaded.
    import runpy

    _read_only(directory, directory=True)
    manifest = directory / "window.json"
    cases = directory / "cases.jsonl"
    _read_only(manifest)
    _read_only(cases)
    if json.loads(manifest.read_bytes()) != {"window_id": window}:
        raise ValueError("Unknown sealed window")
    score = runpy.run_path(str(scorer))["score"] if scorer is not None else None
    columns: dict[str, list[float]] = {digest: [] for digest in digests}
    strata: list[str] = []
    with cases.open(encoding="utf-8") as stream:
        for line in stream:
            row = json.loads(line)
            strata.append(str(row.get("stratum", "")))
            for digest, values in columns.items():
                value = (
                    score(row, digest, artifact_uri if digest == digests[0] else None)
                    if score
                    else row["scores"][digest]
                )
                if not isinstance(value, (int, float)) or not math.isfinite(value):
                    raise ValueError("Invalid observation")
                values.append(float(value))
    return [columns[digest] for digest in digests], strata


def _aggregate(
    directory: Path,
    window: str,
    digests: tuple[str, ...],
    artifact_uri: str,
    scorer: Path | None,
    objective: str,
    direction: Direction,
    seed: int,
    min_samples: int,
) -> HoldoutResult:
    columns, strata = _score_window(directory, window, digests, artifact_uri, scorer)
    values = columns[0]
    n = len(values)
    if n < min_samples:
        return HoldoutResult(
            candidate_digest=digests[0],
            holdout_window_id=window,
            verdict="not_evaluated",
            sample_count=n,
            objectives=(),
            comparisons=(),
        )
    avg = fmean(values)
    binary = all(x in (0, 1) for x in values)
    low, high = _wilson(avg, n) if binary else _bootstrap(values, seed)
    axis = ObjectiveAxis(name=objective, direction=direction, value=avg, ci_low=low, ci_high=high)
    comparisons = []
    for ref, samples in zip(digests[1:], columns[1:], strict=True):
        differences = [x - y for x, y in zip(values, samples, strict=True)]
        lower, upper = _bootstrap(differences, seed)
        comparisons.append(
            PairedConfidenceInterval(
                reference_digest=ref,
                objective=objective,
                direction=direction,
                paired_delta=fmean(differences),
                ci_low=lower,
                ci_high=upper,
                method="paired_bootstrap",
            )
        )
    groups: dict[str, list[float]] = {}
    for group, value in zip(strata, values, strict=True):
        groups.setdefault(group, []).append(value)
    worst = (min if direction == "maximize" else max)(fmean(v) for v in groups.values())
    incumbent = comparisons[0]
    worse = incumbent.ci_high < 0 if direction == "maximize" else incumbent.ci_low > 0
    return HoldoutResult(
        candidate_digest=digests[0],
        holdout_window_id=window,
        verdict="failed" if worse else "passed",
        sample_count=n,
        objectives=(axis,),
        comparisons=tuple(comparisons),
        worst_stratum_score=worst,
    )


class SealedProcessHoldoutEvaluator:
    def __init__(
        self,
        sealed_dir: Path,
        *,
        max_queries: int,
        quota_path: Path,
        experiment_id: str,
        objective: str = "score",
        direction: Direction = "maximize",
        seed: int = 0,
        min_samples: int = 2,
        scorer_path: Path | None = None,
        timeout_seconds: float = 30,
        worker_prefix: tuple[str, ...] = (),
    ) -> None:
        if max_queries < 0 or min_samples < 2 or timeout_seconds <= 0:
            raise ValueError("Invalid sealed evaluation limits")
        self.directory = sealed_dir.absolute()
        # The search account need not have read or traversal access to either location.
        self.scorer = scorer_path.absolute() if scorer_path else None
        self.worker_prefix = worker_prefix
        self._max = max_queries
        self.path = quota_path
        self.experiment_id = experiment_id
        self.objective = objective
        self.direction = direction
        self.seed = seed
        self.min_samples = min_samples
        self.timeout = timeout_seconds
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS sealed_quotas "
                "(id TEXT PRIMARY KEY, ceiling INTEGER, used INTEGER)"
            )
            db.execute(
                "INSERT OR IGNORE INTO sealed_quotas VALUES (?, ?, 0)", (experiment_id, max_queries)
            )
            if (
                db.execute(
                    "SELECT ceiling FROM sealed_quotas WHERE id=?", (experiment_id,)
                ).fetchone()[0]
                != max_queries
            ):
                raise ValueError("Sealed quota already bound to experiment")

    @property
    def max_queries(self) -> int:
        return self._max

    @property
    def remaining_queries(self) -> int:
        with closing(sqlite3.connect(self.path)) as db:
            return int(
                db.execute(
                    "SELECT ceiling-used FROM sealed_quotas WHERE id=?", (self.experiment_id,)
                ).fetchone()[0]
            )

    async def evaluate_holdout(
        self,
        candidate_digest: str,
        artifact_uri: str,
        incumbent_digest: str,
        holdout_window_id: str,
        *,
        reference_digests: tuple[str, ...] = (),
    ) -> HoldoutResult:
        with closing(sqlite3.connect(self.path)) as db, db:
            if not db.execute(
                "UPDATE sealed_quotas SET used=used+1 WHERE id=? AND used<ceiling",
                (self.experiment_id,),
            ).rowcount:
                raise HoldoutQueryLimitExceededError("Sealed query quota exhausted")
        references = tuple(dict.fromkeys((incumbent_digest, *reference_digests)))
        request = json.dumps(
            [
                str(self.directory),
                holdout_window_id,
                (candidate_digest, *references),
                artifact_uri,
                str(self.scorer) if self.scorer else None,
                self.objective,
                self.direction,
                self.seed,
                self.min_samples,
            ]
        ).encode()
        child = None
        try:
            async with asyncio.timeout(self.timeout):
                child = await asyncio.create_subprocess_exec(
                    *self.worker_prefix,
                    sys.executable,
                    "-I",
                    "-m",
                    __package__ + ".holdout",
                    cwd="/",
                    env={},
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL,
                )
                output, _ = await child.communicate(request)
            if child.returncode == 0:
                result = HoldoutResult.model_validate_json(output)
                # Only caller-known identifiers and numeric observations may cross the pipe.
                if (
                    result.candidate_digest == candidate_digest
                    and result.holdout_window_id == holdout_window_id
                    and result.worst_stratum is None
                    and all(
                        a.name == self.objective and a.direction == self.direction and not a.unit
                        for a in result.objectives
                    )
                    and all(
                        c.reference_digest in references
                        and c.objective == self.objective
                        and c.direction == self.direction
                        for c in result.comparisons
                    )
                ):
                    return result
        except (OSError, TimeoutError, ValueError):
            pass
        finally:
            if child is not None and child.returncode is None:
                child.kill()
                await child.wait()
        return HoldoutResult(
            candidate_digest=candidate_digest,
            holdout_window_id=holdout_window_id,
            verdict="untrusted",
            sample_count=0,
            objectives=(),
            comparisons=(),
        )


class SealedFileHoldoutEvaluator(SealedProcessHoldoutEvaluator):
    """Sealed JSONL files use the same child-process boundary as custom trusted scorers."""


def _worker() -> None:
    # Redirect both Python and native writes from a trusted scorer before opening any case.
    with os.fdopen(os.dup(1), "wb") as result_stream, open(os.devnull, "wb") as sink:
        os.dup2(sink.fileno(), 1)
        directory, window, digests, uri, scorer, objective, direction, seed, minimum = json.load(
            sys.stdin
        )
        result = _aggregate(
            Path(directory),
            window,
            tuple(digests),
            uri,
            Path(scorer) if scorer else None,
            objective,
            TypeAdapter(Direction).validate_python(direction),
            seed,
            minimum,
        )
        sys.stdout.flush()
        result_stream.write(result.model_dump_json().encode())


if __name__ == "__main__":
    _worker()
