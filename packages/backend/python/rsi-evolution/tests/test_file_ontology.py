import json
import subprocess
import sys
from pathlib import Path

import pytest
from ancrel_rsi_evolution import (
    CodeMutationDiagnostic,
    ImmutablePathViolationError,
    ScopedCodePolicy,
    ScopedFileOntologyAdapter,
)
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_evolution.ports import ScopedCodeOntologyAdapterPort
from ancrel_task_runtime.models import JsonObject

from test_support import copy_example

DOCS = {"page.md": "# Start\n", "nav.yaml": "title: Start\n", "menu.json": '{"title":"Start"}'}


def validator(path: str, text: str) -> tuple[CodeMutationDiagnostic, ...]:
    if path.endswith(".json") and not isinstance(json.loads(text).get("title"), str):
        return (
            CodeMutationDiagnostic(
                path=path, line=1, code="title_required", message="Expected a string title"
            ),
        )
    if path.endswith(".yaml") and not text.startswith("title: "):
        return (
            CodeMutationDiagnostic(
                path=path, line=1, code="yaml_title", message="Expected a title field"
            ),
        )
    return ()


@pytest.fixture
def files(tmp_path: Path) -> ScopedFileOntologyAdapter:
    root = tmp_path / "workspace"
    root.mkdir()
    for name, content in DOCS.items():
        (root / name).write_text(content)
    (root / "policy.json").write_text("{}")
    immutable = ("policy.json",)
    policy = ScopedCodePolicy(
        mutable_globs=("**",),
        immutable_globs=immutable,
        immutable_manifest_sha256=ScopedFileOntologyAdapter.immutable_manifest(root, immutable),
    )
    return ScopedFileOntologyAdapter(root, policy=policy, validators=[validator])


def test_validators_on_changed_and_added_files(files: ScopedFileOntologyAdapter) -> None:
    calls = []

    def record(path: str, text: str) -> tuple[CodeMutationDiagnostic, ...]:
        calls.append((path, text))
        return ()

    adapter = ScopedFileOntologyAdapter(
        files.root, policy=files.policy, validators=[validator, record]
    )
    old = adapter.normalize({k: v.encode() for k, v in DOCS.items()})
    new: JsonObject = {"page.md": "# Start\r\n", "nav.yaml": "wrong\r", "new.json": "{}"}
    result = adapter.inspect_diff(old, new)
    assert result.changed_paths == ("menu.json", "nav.yaml", "new.json")
    assert result.patch is None
    assert [(d.path, d.line, d.code) for d in result.diagnostics] == [
        ("nav.yaml", 1, "yaml_title"),
        ("new.json", 1, "title_required"),
    ]
    expected_calls = [("nav.yaml", "wrong\n"), ("new.json", "{}")]
    assert calls == expected_calls
    calls.clear()
    assert tuple(CodeMutationDiagnostic.model_validate_json(d) for d in adapter.validate(new)) == (
        result.diagnostics
    )
    assert calls == expected_calls
    new.update({"nav.yaml": "title: valid\r", "new.json": '{"title":"ok"}'})
    patch = adapter.compute_diff(old, new)
    assert "a/menu.json" in patch.diff and "b/new.json" in patch.diff
    normalized = adapter.deserialize(adapter.serialize(new))
    assert normalized["nav.yaml"] == "title: valid\n"
    assert adapter.compute_digest(new) == adapter.compute_digest(normalized)


@pytest.mark.parametrize("name", ["../escape", "/absolute", "x/../escape", ".git/config"])
def test_unsafe_paths(files: ScopedFileOntologyAdapter, name: str) -> None:
    with pytest.raises(ImmutablePathViolationError) as exc:
        files.inspect_diff({}, {name: "new"})
    assert (exc.value.http_status, exc.value.code) == (409, "IMMUTABLE_PATH_VIOLATION")


def test_link_and_manifest_rechecked(files: ScopedFileOntologyAdapter) -> None:
    link = files.root / "link"
    link.symlink_to(files.root.parent)
    with pytest.raises(ImmutablePathViolationError):
        files.validate({"link/secret": "x"})
    link.unlink()
    (files.root / "policy.json").write_text("changed")
    with pytest.raises(ImmutablePathViolationError, match="manifest"):
        files.validate({"page.md": "# Title"})


@pytest.mark.parametrize("new", [{}, {"policy.json": "changed"}])
def test_immutable_delete_or_edit(files: ScopedFileOntologyAdapter, new: JsonObject) -> None:
    with pytest.raises(ImmutablePathViolationError) as exc:
        files.inspect_diff({"policy.json": "{}"}, new)
    assert (exc.value.http_status, exc.value.code) == (409, "IMMUTABLE_PATH_VIOLATION")


@pytest.mark.parametrize("limit", [{"max_changed_files": 1}, {"max_diff_bytes": 1}])
def test_limits(files: ScopedFileOntologyAdapter, limit: dict[str, int]) -> None:
    adapter = ScopedFileOntologyAdapter(files.root, policy=files.policy.model_copy(update=limit))
    with pytest.raises(ImmutablePathViolationError) as exc:
        adapter.compute_diff({}, {"a.md": "new", "b.md": "new"})
    assert (exc.value.http_status, exc.value.code) == (409, "IMMUTABLE_PATH_VIOLATION")


def test_language_specific_checks_are_opt_in(files: ScopedFileOntologyAdapter) -> None:
    plain: ScopedCodeOntologyAdapterPort = files
    source: JsonObject = {"new.py": "import socket", "new.rs": "// native"}
    assert plain.inspect_diff({}, source).patch
    code = ScopedCodeOntologyAdapter(files.root, policy=files.policy)
    assert isinstance(code, ScopedFileOntologyAdapter)
    assert [d.code for d in code.inspect_diff({}, source).diagnostics] == [
        "forbidden_import",
        "native_hook_required",
    ]


def test_content_recipe_sse_replay(tmp_path: Path) -> None:
    recipe = copy_example("be.rsi-content-recipe", tmp_path / "content") / "recipe.py"
    frames = subprocess.check_output([sys.executable, str(recipe)], text=True, timeout=40)
    published, reverted = [
        json.loads(line[6:]) for line in frames.splitlines() if line.startswith("data: ")
    ]
    assert [e["payload"]["kind"] for e in (published, reverted)] == [
        "release_committed",
        "release_reverted",
    ]
    assert published["type"] == reverted["type"] == "artifact_emitted"
    assert published["task_id"] == reverted["task_id"]
    assert reverted["seq"] == published["seq"] + 1
    assert published["payload"]["release_id"] == reverted["payload"]["release_id"]
    assert published["payload"]["git_commit"] != reverted["payload"]["git_commit"]
