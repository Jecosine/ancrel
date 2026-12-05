import asyncio
import json
from pathlib import Path

import pytest
from ancrel_rsi_evolution import HoldoutQueryLimitExceededError
from ancrel_rsi_evolution.holdout import SealedFileHoldoutEvaluator, SealedProcessHoldoutEvaluator
from ancrel_rsi_studio_template.cli import failure

A, B, C = "a" * 64, "b" * 64, "c" * 64
SECRET = "sealed-canary-never-export"
WINDOW = "window"


def window(root: Path, rows: list[dict[str, object]]) -> Path:
    directory = root / "cases"
    directory.mkdir()
    manifest = directory / "window.json"
    manifest.write_text(json.dumps({"window_id": WINDOW}))
    cases = directory / "cases.jsonl"
    cases.write_text("\n".join(map(json.dumps, rows)))
    for p in (cases, manifest):
        p.chmod(0o444)
    directory.chmod(0o555)
    return directory


@pytest.mark.asyncio
async def test_paired_ci_wilson_and_quota(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    directory = window(
        tmp_path,
        [
            {"private": SECRET, "stratum": SECRET, "scores": {A: 1, B: i % 2, C: 1}}
            for i in range(20)
        ],
    )

    def make() -> SealedFileHoldoutEvaluator:
        return SealedFileHoldoutEvaluator(
            directory, max_queries=2, quota_path=tmp_path / "quota", experiment_id="exp", seed=5
        )

    first, second = await asyncio.gather(
        *(
            make().evaluate_holdout(A, "artifact", B, WINDOW, reference_digests=(C,))
            for _ in range(2)
        )
    )
    assert first == second and first.sample_count == 20 and first.verdict == "passed"
    assert first.objectives[0].ci_low == pytest.approx(0.83887, abs=0.0001)
    assert first.comparisons[0].paired_delta == 0.5
    assert 0 < first.comparisons[0].ci_low < 0.5 < first.comparisons[0].ci_high < 1
    assert first.comparisons[1].ci_low == first.comparisons[1].ci_high == 0
    assert make().remaining_queries == 0
    with pytest.raises(HoldoutQueryLimitExceededError) as exc:
        await make().evaluate_holdout(A, "artifact", B, WINDOW)
    assert failure("experiment", exc.value.code, str(exc.value))["exitCode"] == 1
    assert (
        exc.value.http_status == 409
        and SECRET not in first.model_dump_json() + str(exc.value) + caplog.text
    )


@pytest.mark.asyncio
async def test_scrubbed_process_and_no_trace(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    directory = window(tmp_path, [{"private": SECRET}] * 3)
    monkeypatch.setenv("HOST_CANARY", SECRET)
    scorer = tmp_path / "trusted.py"
    scorer.write_text(
        "import os, sys\ndef score(case,digest,uri):\n"
        "    print(case['private'], file=sys.stderr)\n    print(case['private'])\n"
        "    assert 'HOST_CANARY' not in os.environ\n    return int(digest.startswith('a'))\n"
    )
    service = SealedProcessHoldoutEvaluator(
        directory,
        scorer_path=scorer,
        max_queries=3,
        quota_path=tmp_path / "quota",
        experiment_id="demo",
    )
    result = await service.evaluate_holdout(A, "frozen", B, WINDOW)
    assert result.verdict == "passed" and result.comparisons[0].paired_delta == 1
    scorer.write_text("def score(case,digest,uri):\n    raise ValueError(case['private'])")
    error = await service.evaluate_holdout(A, "frozen", B, WINDOW)
    assert error.verdict == "untrusted" and not error.comparisons
    directory.chmod(0o755)
    assert (await service.evaluate_holdout(A, "frozen", B, WINDOW)).verdict == "untrusted"
    assert SECRET not in result.model_dump_json() + error.model_dump_json() + "".join(
        capfd.readouterr()
    )


@pytest.mark.asyncio
async def test_insufficient_samples_and_wrong_window(tmp_path: Path) -> None:
    directory = window(tmp_path, [{"scores": {A: 1, B: 1}}])
    service = SealedFileHoldoutEvaluator(
        directory, max_queries=2, quota_path=tmp_path / "q", experiment_id="exp"
    )
    assert (await service.evaluate_holdout(A, "frozen", B, WINDOW)).verdict == "not_evaluated"
    assert (await service.evaluate_holdout(A, "frozen", B, "other")).verdict == "untrusted"
