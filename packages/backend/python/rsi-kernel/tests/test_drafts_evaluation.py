from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from threading import Barrier
from unittest.mock import AsyncMock, Mock

import pytest
from ancrel_rsi_kernel.artifacts import assert_baseline_eligible
from ancrel_rsi_kernel.errors import ExternalDraftModifiedError, RevisionConflictError
from ancrel_rsi_kernel.evaluation import EvalGate, evaluation_digest
from ancrel_rsi_kernel.models import PerCaseOutcome, Verdict
from ancrel_rsi_kernel.storage import InvalidRequestError
from kernel_fixtures import BASE, CANDIDATE, Services, golden_run, golden_suites

from test_support.vectors import records


@pytest.mark.asyncio
async def test_evaluator_must_report_the_frozen_case_memberships() -> None:
    suites = golden_suites()
    run = golden_run("passed")
    evidence = Mock()
    evidence.select_suites.return_value = suites
    evidence.freeze_inputs.side_effect = EvalGate.freeze_inputs
    evaluator = AsyncMock()
    evaluator.evaluate.return_value = run
    args = ("demo", "draft", run.candidate_digest, evidence, evaluator, Mock())
    assert await EvalGate.evaluate(*args) == run
    evaluator.evaluate.return_value = run.model_copy(update={"input_fingerprint": "0" * 64})
    with pytest.raises(InvalidRequestError):
        await EvalGate.evaluate(*args)
    evaluator.evaluate.return_value = run.model_copy(update={"outcomes": []})
    with pytest.raises(InvalidRequestError):
        await EvalGate.evaluate(*args)


def test_artifact_lineage_and_integrity(host: Services) -> None:
    root = host.drafts.accepted("demo").artifact
    ref = host.artifacts.put(CANDIDATE, root.artifact_id, complete=False)
    assert ref.parent_artifact_id == root.artifact_id
    assert host.artifacts.read(root) == BASE
    with pytest.raises(InvalidRequestError):
        assert_baseline_eligible(ref)
    with pytest.raises(InvalidRequestError):
        host.artifacts.read(ref.model_copy(update={"complete": True}))
    (host.artifacts.root / ref.relative_uri).write_bytes(b"broken")
    with pytest.raises(OSError):
        host.artifacts.read(ref)


def test_f3_concurrent_cas_and_vector03(host: Services, tmp_path: Path) -> None:
    a = host.drafts
    base = a.accepted("demo")
    draft = a.open("demo", base.revision_id)
    second = Services(tmp_path).drafts
    candidate = host.codec.deserialize(CANDIDATE)
    with pytest.raises(InvalidRequestError):
        a.update(draft.draft_id, candidate, expected_draft_revision=1)
    with pytest.raises(InvalidRequestError):
        a.update(draft.draft_id, candidate, base_revision=base.revision_id)
    barrier = Barrier(2)

    def save(i: int) -> str:
        barrier.wait(5)
        try:
            updated, change = (a, second)[i].update(
                draft.draft_id, candidate, base_revision=base.revision_id, expected_draft_revision=1
            )
        except RevisionConflictError as exc:
            assert exc.http_status == 409
            return "conflict"
        data = records("03")
        artifact, golden = data["ArtifactRef"], data["Draft"]
        diff, patch = data["UnifiedDiffPayload"], data["DraftChange"]
        assert base.artifact.sha256 == artifact["sha256"]
        assert updated.draft_revision == golden["draft_revision"]
        assert updated.content_sha256 == golden["content_sha256"]
        assert change.patch.model_dump() == diff == patch["patch"]
        assert change.expected_draft_revision == patch["expected_draft_revision"]
        return "saved"

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(save, (0, 1))) == ["conflict", "saved"]
    assert a.get(draft.draft_id).base_revision == base.revision_id
    assert a.accepted("demo") == base


@pytest.mark.parametrize("mutation", ["overwrite", "extra", "delete", "symlink"])
def test_f8_external_edit_persists_hold(host: Services, mutation: str, tmp_path: Path) -> None:
    store = host.drafts
    draft = store.open("demo", store.accepted("demo").revision_id)
    path = store.workspace / draft.draft_id / "material"
    if mutation == "overwrite":
        path.write_bytes(b"external")
    elif mutation == "extra":
        (path.parent / "extra").write_bytes(b"external")
    else:
        path.unlink()
        if mutation == "symlink":
            path.symlink_to(host.target.path)
    with pytest.raises(ExternalDraftModifiedError):
        store.update(
            draft.draft_id,
            {"text": "replacement"},
            base_revision=draft.base_revision,
            expected_draft_revision=1,
        )
    assert Services(tmp_path).drafts.get(draft.draft_id).external_modified
    assert store.material(draft.draft_id) == BASE
    assert host.target.path.read_bytes() == BASE
    if mutation == "overwrite":
        assert path.read_bytes() == b"external"


@pytest.mark.parametrize("verdict", ["passed", "failed", "not_evaluated", "untrusted"])
def test_vector06_reports_and_vector07_digest(verdict: Verdict) -> None:
    suites = golden_suites()
    golden = golden_run(verdict)
    frozen = EvalGate.freeze_inputs(suites[::-1], sha256(CANDIDATE).hexdigest())
    report = EvalGate.summarize(frozen, golden.outcomes, eval_run_id=golden.eval_run_id)
    assert report == golden
    if verdict == "untrusted":
        assert evaluation_digest(report) == records("07")["ReleasePreview"]["eval_verdict_digest"]
    frozen.suites[0].case_ids.append("mutation")
    with pytest.raises(InvalidRequestError):
        EvalGate.summarize(frozen, [])


def test_missing_duplicate_and_partial_evidence() -> None:
    suites = golden_suites()
    frozen = EvalGate.freeze_inputs(suites, "a" * 64)
    missing = EvalGate.summarize(frozen, [])
    assert missing.verdict == "not_evaluated" and missing.unique_case_count == 3
    assert [t.coverage for t in missing.tiers] == [0, 0, 0]
    outcome = PerCaseOutcome(case_id="a", verdict="passed", trust_level="partial", violations=[])
    assert EvalGate.summarize(frozen, [outcome]).verdict == "untrusted"
    with pytest.raises(InvalidRequestError):
        EvalGate.summarize(frozen, [outcome, outcome])
