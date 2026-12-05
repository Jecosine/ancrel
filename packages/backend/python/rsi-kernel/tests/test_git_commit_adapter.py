import multiprocessing
import os
import sqlite3
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import pytest
from ancrel_rsi_kernel import GitCommitAdapter
from ancrel_rsi_kernel.errors import RevisionConflictError, WritebackConflictHeldError
from ancrel_rsi_kernel.evaluation import EvalGate
from ancrel_rsi_kernel.models import (
    EvaluationSuite,
    ExternalRevert,
    PerCaseOutcome,
    ReleaseRecord,
    UnifiedDiffPayload,
)
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.storage import canonical, digest
from ancrel_rsi_kernel.writeback import WritebackJournal, WritebackReconciler
from conftest import Services

URI = "git://main/content"
BASE = canonical({"content/a.md": "original\n", "content/old.md": "old\n"})
CANDIDATE = canonical(
    {"content/a.md": "published\n", "content/new.md": "new\n", "content/old.md": None}
)


def git(root: Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(root), *args]).decode().strip()


class GitHost:
    def __init__(self, root: Path) -> None:
        self.repo = root / "repo"
        self.services = Services(root)
        self.adapter = GitCommitAdapter(self.repo, expected_branch="main")
        self.journal = WritebackJournal(self.services.db, self.services.artifacts, self.adapter)
        self.previews = ReleasePreviewManager(self.journal, tier_order=("content",))
        self.ctx = self.services.context(self.services.drafts.accepted("demo").revision_id)
        self.ctx = self.ctx.model_copy(
            update={"capabilities": ["human", "release.publish", "release.revert_external"]}
        )

    def preview(self) -> str:
        gate = EvalGate(("content",))
        frozen = gate.freeze_inputs(
            [EvaluationSuite(suite_id="files", tier="content", case_ids=["check"])],
            digest(CANDIDATE),
        )
        evaluation = gate.summarize(
            frozen,
            [
                PerCaseOutcome(
                    case_id="check", verdict="passed", trust_level="verified", violations=[]
                )
            ],
        )
        return self.previews.create(
            scope_id="demo",
            base_revision=self.ctx.base_revision,
            material=CANDIDATE,
            evaluation=evaluation,
            diff=UnifiedDiffPayload(diff="+published"),
            target_uri=URI,
        ).preview_id

    def publish(self, pid: str) -> ReleaseRecord:
        return self.previews.submit(pid, material=CANDIDATE, ctx=self.ctx, reason="reviewed")

    def revert(self, release: ReleaseRecord) -> str:
        req = ExternalRevert(
            kind="external_revert",
            release_id=release.release_id,
            target_uri=URI,
            actor=self.ctx.actor,
            expected_target_digest=digest(CANDIDATE),
        )
        return self.journal.revert_external(req, BASE, self.ctx).post_digest


@pytest.fixture
def host_git(tmp_path: Path) -> GitHost:
    repo = tmp_path / "repo"
    (repo / "content").mkdir(parents=True)
    git(repo, "init", "-b", "main")
    git(repo, "config", "user.name", "Repository Owner")
    git(repo, "config", "user.email", "owner@local")
    (repo / "content/a.md").write_bytes(b"original\n")
    (repo / "content/old.md").write_bytes(b"old\n")
    (repo / "outside").write_text("other")
    git(repo, "add", ".")
    git(repo, "commit", "-m", "initial")
    Services(tmp_path).drafts.initialize("demo", {"text": BASE.decode()})
    return GitHost(tmp_path)


def test_publish_verify_and_inverse_commit(host_git: GitHost) -> None:
    h = host_git
    assert h.adapter.inspect_target(URI).digest == digest(BASE)
    pid = h.preview()
    release = h.publish(pid)
    assert h.journal.get(pid).state == "COMMITTED"
    assert h.adapter.verify_applied(URI, digest(CANDIDATE))
    message = git(h.repo, "show", "-s", "--format=%B")
    for name, value in {
        "Preview-Id": pid,
        "Trace-Id": h.ctx.trace_id,
        "Operation-Id": h.ctx.command_id,
        "Release-Id": release.release_id,
        "Content-Digest": digest(CANDIDATE),
    }.items():
        assert f"Ancrel-{name}: {value}" in message
    assert git(h.repo, "show", "-s", "--format=%an <%ae>") == "Ancrel Bot <ancrel@local>"
    assert not (h.repo / "content/old.md").exists()
    assert (h.repo / "content/new.md").read_text() == "new\n"
    assert git(h.repo, "status", "--porcelain") == ""
    assert h.revert(release) == h.revert(release) == digest(BASE)
    assert (h.repo / "content/a.md").read_bytes() == b"original\n"
    assert (h.repo / "content/old.md").read_bytes() == b"old\n"
    assert not (h.repo / "content/new.md").exists()
    assert f"Ancrel-Revert-Of: {release.release_id}" in git(h.repo, "log", "-1", "--format=%B")
    assert git(h.repo, "rev-list", "--count", "HEAD") == "3"
    assert git(h.repo, "status", "--porcelain") == ""


@pytest.mark.parametrize("change", ["tracked", "untracked", "staged", "already-dirty"])
def test_dirty_work_held_untouched(host_git: GitHost, change: str) -> None:
    h = host_git
    pid = h.preview() if change != "already-dirty" else None
    name = {"untracked": "content/new.md", "staged": "outside"}.get(change, "content/a.md")
    (h.repo / name).write_bytes(b"my unfinished\r\nwork\xff")
    if change == "staged":
        git(h.repo, "add", "--", name)
    before = git(h.repo, "status", "--porcelain")
    index = git(h.repo, "write-tree")
    snapshot = h.adapter.inspect_target(URI)
    assert snapshot.conflicted and snapshot.dirty_paths == (name,)
    pid = pid or h.preview()
    with pytest.raises(WritebackConflictHeldError) as exc:
        h.publish(pid)
    assert exc.value.details["dirty_paths"] == [name]
    assert h.journal.get(pid).state == "CONFLICT_HELD"
    assert (h.repo / name).read_bytes() == b"my unfinished\r\nwork\xff"
    assert git(h.repo, "status", "--porcelain") == before
    assert git(h.repo, "write-tree") == index
    assert git(h.repo, "stash", "list") == ""
    assert git(h.repo, "rev-list", "--count", "HEAD") == "1"


def _die_after_git_commit(root: Path, pid: str) -> None:
    h = GitHost(root)
    with patch.object(h.adapter, "verify_applied", side_effect=lambda *args: os._exit(19)):
        h.publish(pid)


@pytest.mark.parametrize("replace_head", [False, True])
def test_git_crash_reconciliation(host_git: GitHost, tmp_path: Path, replace_head: bool) -> None:
    pid = host_git.preview()
    process = multiprocessing.get_context("spawn").Process(
        target=_die_after_git_commit, args=(tmp_path, pid)
    )
    process.start()
    process.join(20)
    assert process.exitcode == 19
    h = GitHost(tmp_path)
    assert h.journal.get(pid).state == "INTENT"
    if replace_head:
        # Keep every byte and trailer. Only the commit OID distinguishes the replacement.
        git(h.repo, "commit", "--amend", "--no-edit", "--author=Other <other@local>")
    oid = git(h.repo, "rev-parse", "HEAD")
    (entry,) = WritebackReconciler(h.journal).reconcile()
    if replace_head:
        assert entry.state == "CONFLICT_HELD"
        with pytest.raises(WritebackConflictHeldError):
            h.publish(pid)
    else:
        assert entry.state == "RECONCILED"
        assert h.publish(pid) == GitHost(tmp_path).publish(pid)
    assert git(h.repo, "rev-parse", "HEAD") == oid
    assert git(h.repo, "rev-list", "--count", "HEAD") == "2"


@pytest.mark.parametrize("drift", ["overlap", "branch", "rewind", "binary", "link"])
def test_revert_conflict_preserves_new_head(host_git: GitHost, drift: str) -> None:
    h = host_git
    pid = h.preview()
    release = h.publish(pid)
    if drift in {"overlap", "binary", "link"}:
        path = h.repo / "content/a.md"
        if drift == "link":
            path.unlink()
            path.symlink_to("../outside")
        else:
            path.write_bytes(b"external" if drift == "overlap" else b"\xff")
        git(h.repo, "commit", "-am", "subsequent edit")
    elif drift == "branch":
        git(h.repo, "switch", "-c", "elsewhere")
    else:
        git(h.repo, "reset", "--hard", "HEAD^")
    oid = git(h.repo, "rev-parse", "HEAD")
    with pytest.raises(WritebackConflictHeldError):
        h.revert(release)
    assert h.journal.get(pid).state == "CONFLICT_HELD"
    assert git(h.repo, "rev-parse", "HEAD") == oid
    assert git(h.repo, "status", "--porcelain") == git(h.repo, "ls-files", "-u") == ""
    assert not (h.adapter.git_dir / "REVERT_HEAD").exists()
    assert not (h.adapter.git_dir / "sequencer").exists()


def hook(h: GitHost, body: str) -> None:
    path = h.adapter.git_dir / "hooks/pre-commit"
    path.write_text("#!" + sys.executable + "\n" + body)
    path.chmod(0o755)


def test_hook_failure_discards_private_stage(host_git: GitHost) -> None:
    h = host_git
    hook(h, "raise SystemExit(1)")
    pid = h.preview()
    with pytest.raises(RevisionConflictError):
        h.publish(pid)
    assert git(h.repo, "status", "--porcelain") == ""
    assert git(h.repo, "worktree", "list", "--porcelain").count("worktree ") == 1
    assert h.adapter.inspect_target(URI).digest == digest(BASE)
    assert WritebackReconciler(h.journal).reconcile()[0].state == "RECONCILED"
    opted_in = GitCommitAdapter(h.repo, allow_no_verify=True)
    assert opted_in.apply_conditional(URI, digest(BASE), CANDIDATE).post_digest == digest(CANDIDATE)


def test_git_hook_runs_outside_sqlite_write_lock(host_git: GitHost, tmp_path: Path) -> None:
    h = host_git
    started, resume = tmp_path / "started", tmp_path / "resume"
    hook(
        h,
        f"from pathlib import Path\nimport time\nPath({str(started)!r}).touch()\n"
        f"for _ in range(500):\n if Path({str(resume)!r}).exists(): break\n time.sleep(.02)\n"
        "else: raise SystemExit(1)",
    )
    pid = h.preview()
    with ThreadPoolExecutor(1) as pool:
        publish = pool.submit(h.publish, pid)
        try:
            deadline = time.monotonic() + 6
            while not started.exists() and time.monotonic() < deadline:
                time.sleep(0.01)
            assert started.exists()
            with sqlite3.connect(h.services.db.path, timeout=0) as db:
                db.execute("BEGIN IMMEDIATE")
                assert h.journal.get(pid).state == "INTENT"
        finally:
            resume.touch()
        assert h.publish(pid) == publish.result(timeout=8)


@pytest.mark.parametrize(
    "name",
    ["../bad", ".git/config", "content/.GIT/config", "outside", "/absolute", "content/link/file"],
)
def test_bundle_scope_and_paths(host_git: GitHost, name: str, tmp_path: Path) -> None:
    h = host_git
    # A Git-ignored symlink also must not be traversed.
    (h.adapter.git_dir / "info/exclude").write_text("content/link\n")
    (h.repo / "content/link").symlink_to(tmp_path)
    with pytest.raises(RevisionConflictError):
        h.adapter.apply_conditional(URI, digest(BASE), canonical({name: "bad"}))
    assert h.adapter.inspect_target(URI).digest == digest(BASE)
    assert not (tmp_path / "file").exists()


@pytest.mark.parametrize("marker", ["MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"])
def test_sequencer_is_held(host_git: GitHost, marker: str) -> None:
    h = host_git
    pid = h.preview()
    oid = git(h.repo, "rev-parse", "HEAD") + "\n"
    (h.adapter.git_dir / marker).write_text(oid)
    assert h.adapter.inspect_target(URI).sequencer == (marker,)
    with pytest.raises(WritebackConflictHeldError):
        h.publish(pid)
    assert (h.adapter.git_dir / marker).read_text() == oid
    assert h.journal.get(pid).state == "CONFLICT_HELD"


def test_linked_worktree_allowlist_and_encoded_branch(host_git: GitHost, tmp_path: Path) -> None:
    h = host_git
    tree = tmp_path / "linked tree"
    git(h.repo, "worktree", "add", "-b", "release/docs", str(tree))
    adapter = GitCommitAdapter(tree, allowed_paths=("content/a.md",))
    with pytest.raises(RevisionConflictError):
        adapter.apply_conditional("outside", digest(canonical({})), canonical({}))
    uri = "git://release%2Fdocs/content"
    expected = digest(canonical({"content/a.md": "original\n"}))
    assert adapter.inspect_target("content").digest == expected
    with pytest.raises(RevisionConflictError):
        adapter.apply_conditional(uri, expected, CANDIDATE)
    candidate = canonical({"content/a.md": "linked"})
    adapter.apply_conditional(uri, expected, candidate)
    assert adapter.verify_applied(uri, digest(candidate))
    assert (tree / "content/old.md").read_text() == "old\n"
    assert (h.repo / "content/a.md").read_text() == "original\n"


def test_ref_hook_failure_precedes_checkout(host_git: GitHost) -> None:
    h = host_git
    path = h.adapter.git_dir / "hooks/reference-transaction"
    path.write_text(
        '#!/bin/sh\nif [ "$1" = prepared ] && grep -q refs/heads/main; then exit 1; fi\n'
    )
    path.chmod(0o755)
    pid = h.preview()
    with pytest.raises(WritebackConflictHeldError):
        h.publish(pid)
    assert h.journal.get(pid).state == "CONFLICT_HELD"
    assert h.adapter.inspect_target(URI).digest == digest(BASE)
    assert git(h.repo, "status", "--porcelain") == ""
    assert git(h.repo, "for-each-ref", "refs/ancrel") == ""


def test_concurrent_edit_during_preparation_is_held(host_git: GitHost) -> None:
    h = host_git
    local_file = h.repo / "content/a.md"
    hook(h, f"from pathlib import Path\nPath({str(local_file)!r}).write_bytes(b'editor')\n")
    pid = h.preview()
    with pytest.raises(WritebackConflictHeldError):
        h.publish(pid)
    assert h.journal.get(pid).state == "CONFLICT_HELD"
    assert local_file.read_bytes() == b"editor"
    assert git(h.repo, "diff", "--cached", "--name-only") == ""
    assert git(h.repo, "rev-list", "--count", "HEAD") == "1"


def test_inverse_restores_original_blob_and_mode(host_git: GitHost) -> None:
    h = host_git
    original = h.repo / "content/old.md"
    original.write_bytes(b"old\r\n")
    original.chmod(0o755)
    git(h.repo, "add", "content/old.md")
    git(h.repo, "commit", "-m", "executable with CRLF")
    before = git(h.repo, "rev-parse", "HEAD^{tree}")
    release = h.publish(h.preview())
    assert not original.exists()
    assert h.revert(release) == digest(BASE)
    assert git(h.repo, "rev-parse", "HEAD^{tree}") == before
    assert original.read_bytes() == b"old\r\n"


def test_clean_filter_cannot_hide_user_edit(host_git: GitHost) -> None:
    h = host_git
    attr = h.adapter.git_dir / "info/attributes"
    attr.write_text("content/a.md filter=trim\n")
    git(h.repo, "config", "filter.trim.clean", "sed 's/ *$//'")
    pid = h.preview()
    (h.repo / "content/a.md").write_bytes(b"original   \n")
    git(h.repo, "add", "content/a.md")
    assert git(h.repo, "status", "--porcelain") == ""
    with pytest.raises(WritebackConflictHeldError):
        h.publish(pid)
    assert h.journal.get(pid).state == "CONFLICT_HELD"
    assert h.adapter.inspect_target(URI).dirty_paths == ("content/a.md",)
    assert (h.repo / "content/a.md").read_bytes() == b"original   \n"


def test_first_commit_and_revert_on_unborn_branch(tmp_path: Path) -> None:
    git(tmp_path, "init", "-b", "main")
    adapter = GitCommitAdapter(tmp_path)
    empty, material = canonical({}), canonical({"a.md": "Hello"})
    assert adapter.inspect_target(".").digest == digest(empty)
    adapter.apply_conditional(".", digest(empty), material)
    assert adapter.verify_applied(".", digest(material))
    assert git(tmp_path, "rev-list", "--count", "HEAD") == "1"
    release = git(tmp_path, "show", "-s", "--format=%(trailers:key=Ancrel-Release-Id,valueonly)")
    request = ExternalRevert(
        kind="external_revert",
        release_id=release,
        target_uri=".",
        actor="editor",
        expected_target_digest=digest(material),
    )
    adapter.revert_external(request, empty)
    assert git(tmp_path, "ls-files") == git(tmp_path, "status", "--porcelain") == ""
    assert git(tmp_path, "rev-list", "--count", "HEAD") == "2"


def test_ignored_file_at_destination_is_preserved(host_git: GitHost) -> None:
    h = host_git
    (h.adapter.git_dir / "info/exclude").write_text("content/new.md\n")
    pid = h.preview()
    (h.repo / "content/new.md").write_bytes(b"local-only")
    with pytest.raises(WritebackConflictHeldError) as exc:
        h.publish(pid)
    assert exc.value.details["dirty_paths"] == ["content/new.md"]
    assert h.journal.get(pid).state == "CONFLICT_HELD"
    assert (h.repo / "content/new.md").read_bytes() == b"local-only"
    assert git(h.repo, "status", "--porcelain") == ""
