import hashlib
import json
from pathlib import Path
from unittest.mock import Mock

import pytest
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_evolution.errors import ImmutablePathViolationError
from ancrel_rsi_evolution.models import CodeMutationDiagnostic, ScopedCodePolicy
from ancrel_rsi_kernel.artifacts import LocalArtifactStore
from ancrel_rsi_kernel.drafts import DraftStore
from ancrel_rsi_kernel.storage import InvalidRequestError, KernelDatabase
from ancrel_task_runtime.models import JsonObject


@pytest.fixture
def adapter(tmp_path: Path) -> ScopedCodeOntologyAdapter:
    root = tmp_path / "solver"
    (root / "verifier").mkdir(parents=True)
    (root / "verifier/check.py").write_bytes(b"LIMIT = 2\r\n")
    (root / "bench").mkdir()
    (root / "bench/case").write_bytes(b"2")
    (root / "README").write_bytes(b"v1")
    immutable = ("verifier/**", "bench/**")
    policy = ScopedCodePolicy(
        mutable_globs=("code/**/*.py",),
        immutable_globs=immutable,
        immutable_manifest_sha256=ScopedCodeOntologyAdapter.immutable_manifest(root, immutable),
    )
    return ScopedCodeOntologyAdapter.from_workspace(root, policy=policy)


def test_pinned_raw_manifest_and_recheck(adapter: ScopedCodeOntologyAdapter) -> None:
    root = adapter.root
    digests = {
        p: hashlib.sha256((root / p).read_bytes()).hexdigest()
        for p in ("bench/case", "verifier/check.py")
    }
    assert (
        adapter.policy.immutable_manifest_sha256
        == hashlib.sha256(
            json.dumps(digests, sort_keys=True, separators=(",", ":")).encode()
        ).hexdigest()
    )
    (root / "verifier/check.py").write_bytes(b"LIMIT = 2\n")
    with pytest.raises(ImmutablePathViolationError):
        ScopedCodeOntologyAdapter.from_workspace(root, policy=adapter.policy)
    with pytest.raises(ImmutablePathViolationError):
        adapter.compute_diff({}, {})


@pytest.mark.parametrize(
    "path",
    [
        "../code/run.py",
        "/code/run.py",
        r"code\run.py",
        "C:/code/run.py",
        "code/nul\0.py",
        "bench/new",
        "verifier/new",
        "code/../verifier/check.py",
        "README",
        "new-file",
    ],
)
def test_f9_scope_and_names(adapter: ScopedCodeOntologyAdapter, path: str) -> None:
    with pytest.raises(ImmutablePathViolationError) as exc:
        adapter.compute_diff({}, {path: "NEW = 1\n"})
    assert (exc.value.http_status, exc.value.code) == (409, "IMMUTABLE_PATH_VIOLATION")


@pytest.mark.parametrize("path", ["bench/case", "README", "verifier/check.py"])
def test_readonly_delete_modify_and_rename(adapter: ScopedCodeOntologyAdapter, path: str) -> None:
    before = adapter.normalize({path: (adapter.root / path).read_bytes()})
    for after in ({}, {path: "changed"}, {"code/new.py": "new = True"}):
        with pytest.raises(ImmutablePathViolationError):
            adapter.inspect_diff(before, after)


@pytest.mark.parametrize("target", ["verifier", "directory-outside", "missing"])
def test_symlinks_rejected_before_read(adapter: ScopedCodeOntologyAdapter, target: str) -> None:
    (adapter.root.parent / "directory-outside").mkdir()
    link = adapter.root / "code"
    link.symlink_to(adapter.root / target if target == "verifier" else adapter.root.parent / target)
    with pytest.raises(ImmutablePathViolationError):
        adapter.compute_diff({}, {"code/new.py": "a = 2"})
    with pytest.raises(ImmutablePathViolationError):
        ScopedCodeOntologyAdapter.from_workspace(adapter.root, policy=adapter.policy)


@pytest.mark.parametrize(
    ("source", "code"),
    [
        ("import subprocess as sp", "forbidden_import"),
        ("from os import path", "forbidden_import"),
        ("from urllib import request as r", "forbidden_import"),
        ("builtins.eval('1')", "forbidden_call"),
        ("from builtins import eval as evaluate\nevaluate('1')", "forbidden_call"),
        ("__import__('math')", "forbidden_call"),
        ("def bad(:", "syntax_error"),
    ],
)
def test_f9_diagnostics_before_draft_and_evaluation(
    tmp_path: Path, adapter: ScopedCodeOntologyAdapter, source: str, code: str
) -> None:
    drafts = DraftStore(
        KernelDatabase(tmp_path / "db"),
        LocalArtifactStore(tmp_path / "blobs"),
        adapter,
        tmp_path / "drafts",
    )
    revision = drafts.initialize("scope", {})
    draft = drafts.open("scope", revision.revision_id)
    candidate: JsonObject = {"code/test.py": source}
    result = adapter.inspect_diff({}, candidate)
    assert result.patch is None
    (issue,) = result.diagnostics
    assert (issue.code, issue.path) == (code, "code/test.py") and issue.line
    assert CodeMutationDiagnostic.model_validate_json(adapter.validate(candidate)[0]) == issue
    sandbox = Mock()
    with pytest.raises(InvalidRequestError):
        drafts.update(
            draft.draft_id,
            candidate,
            base_revision=revision.revision_id,
            expected_draft_revision=draft.draft_revision,
        )
        sandbox.run()
    sandbox.run.assert_not_called()
    assert drafts.get(draft.draft_id) == draft
    with pytest.raises(ImmutablePathViolationError):
        adapter.compute_diff({}, candidate)


def test_sorted_diff_digest_and_limits(adapter: ScopedCodeOntologyAdapter) -> None:
    before = adapter.normalize({"code/a.py": b"x=1\r\n", "code/z/old.py": b"# removed"})
    after = adapter.normalize({"code/new.py": b"", "code/a.py": b"x=2\r"})
    result = adapter.inspect_diff(before, after)
    assert result.changed_paths == ("code/a.py", "code/new.py", "code/z/old.py")
    patch = adapter.compute_diff(before, after)
    assert result.patch == patch
    assert patch.diff == (
        "--- a/code/a.py\n+++ b/code/a.py\n@@ -1 +1 @@\n-x=1\n+x=2\n"
        "diff --git a/code/new.py b/code/new.py\nnew file mode 100644\n"
        "--- a/code/z/old.py\n+++ /dev/null\n@@ -1 +0,0 @@\n-# removed\n"
        "\\ No newline at end of file\n"
    )
    assert adapter.compute_digest(after) == hashlib.sha256(adapter.serialize(after)).hexdigest()
    assert adapter.deserialize(adapter.serialize(after)) == after
    for limits in ({"max_changed_files": 2}, {"max_diff_bytes": len(patch.diff.encode()) - 1}):
        limited = ScopedCodeOntologyAdapter.from_workspace(
            adapter.root, policy=adapter.policy.model_copy(update=limits)
        )
        with pytest.raises(ImmutablePathViolationError):
            limited.compute_diff(before, after)


def test_native_sources_require_host_check(adapter: ScopedCodeOntologyAdapter) -> None:
    policy = adapter.policy.model_copy(update={"mutable_globs": ("code/**",)})
    source: JsonObject = {"code/solve.rs": "fn main() {}"}
    closed = ScopedCodeOntologyAdapter.from_workspace(adapter.root, policy=policy)
    assert closed.inspect_diff({}, source).diagnostics[0].code == "native_hook_required"
    check = Mock(return_value=())
    checked = ScopedCodeOntologyAdapter(adapter.root, policy=policy, native_safety_hook=check)
    assert checked.inspect_diff({}, source).patch
    check.assert_called_once_with("code/solve.rs", "fn main() {}")
