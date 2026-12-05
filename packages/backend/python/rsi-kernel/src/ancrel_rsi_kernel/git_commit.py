"""Conditional publication to a checked-out branch of a local Git repository.

Targets are a repo-relative file/directory ('.' for the root), or git://branch/scope.
Percent-encode slashes in branch names. Bundle keys are always repo-relative.
Bundles replace the entire selected scope. Missing keys delete tracked files, and
explicit nulls are retained as tombstones in the commit's material identity.
"""

import hashlib
import json
import os
import stat
import subprocess
import unicodedata
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from pathlib import Path, PureWindowsPath
from tempfile import TemporaryDirectory, TemporaryFile
from urllib.parse import unquote

from .errors import RevisionConflictError, WritebackConflictHeldError
from .models import ExternalRevert
from .ports.commit import ApplyResult, TargetSnapshot, commit_identity
from .storage import canonical, digest, file_lock, new_id

__all__ = ["GitCommitAdapter", "GitTargetSnapshot"]

type Bundle = dict[str, str | None]
_UNBORN = "unborn"


def _path(name: str) -> None:
    parts = name.split("/")
    if (
        PureWindowsPath(name).drive
        or "\\" in name
        or any(ord(c) < 32 or ord(c) == 127 for c in name)
        or any(
            p in ("", ".", "..")
            or p.casefold().rstrip(" .") in (".git", "git~1")
            or ":" in p
            or p.endswith((" ", "."))
            for p in parts
        )
    ):
        raise RevisionConflictError("Unsafe Git bundle path", details={"path": name})


def _within(name: str, scope: str) -> bool:
    return scope == "." or name == scope or name.startswith(scope + "/")


def _git_environment() -> dict[str, str]:
    # Do not inherit another checkout's GIT_DIR, index, pathspec or author overrides.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_LITERAL_PATHSPECS="1", GIT_OPTIONAL_LOCKS="0")
    return env


def _git(root: Path, *args: str, data: bytes = b"") -> bytes:
    result = subprocess.run(
        ["git", "-C", str(root), *args], input=data, capture_output=True, env=_git_environment()
    )
    if result.returncode:
        raise RevisionConflictError(
            "Git refused the operation",
            details={"command": args[0], "stderr": result.stderr.decode(errors="replace").strip()},
        )
    return result.stdout


def _bundle(payload: bytes) -> Bundle:
    try:
        value = json.loads(payload.decode("utf-8"))
    except ValueError as exc:
        raise RevisionConflictError("Expected a UTF-8 JSON file map") from exc
    if not isinstance(value, dict) or canonical(value) != payload:
        raise RevisionConflictError("Expected a canonical JSON file map")
    for name, content in value.items():
        _path(name)
        if content is not None and (not isinstance(content, str) or "\r" in content):
            raise RevisionConflictError("Expected LF-normalized text or null")
        if content is not None:
            content.encode("utf-8", errors="strict")
    return value


def _trailers(root: Path, head: str) -> dict[str, str]:
    body = _git(root, "show", "-s", "--format=%(trailers:only,unfold)", head)
    return dict(line.split(": ", 1) for line in body.decode().splitlines() if ": " in line)


def _ref(release: str, reverting: bool) -> str:
    kind = "reverts" if reverting else "releases"
    return f"refs/ancrel/{kind}/{digest(release.encode())}"


def _read_file(root: Path, path: str) -> bytes:
    if os.open not in os.supports_dir_fd:
        # Windows opens junctions as directories. Reject them along with symlinks.
        entry = root
        for part in path.split("/"):
            entry /= part
            if entry.is_symlink() or entry.is_junction():
                raise RevisionConflictError("Linked path", details={"path": path})
        return entry.read_bytes()
    with ExitStack() as stack:
        flags = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
        fd = os.open(root, flags)
        stack.callback(os.close, fd)
        *parents, name = path.split("/")
        for part in parents:
            fd = os.open(part, flags, dir_fd=fd)
            stack.callback(os.close, fd)
        leaf = os.open(name, os.O_NOFOLLOW | os.O_RDONLY | os.O_NONBLOCK, dir_fd=fd)
        with os.fdopen(leaf, "rb") as stream:
            if not stat.S_ISREG(os.fstat(leaf).st_mode):
                raise RevisionConflictError("Expected a regular file", details={"path": path})
            return stream.read()


def _tracked_text(root: Path, path: str, meta: bytes) -> str:
    _path(path)
    if meta.split()[0] not in (b"100644", b"100755"):
        raise RevisionConflictError("Expected a regular text file", details={"path": path})
    blob = meta.split()[2].decode()
    raw_text = _read_file(root, path)
    normalized = raw_text.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    # Clean filters and stat caching can mask local edits from porcelain. Permit
    # newline conversion only. Fetch the committed blob only when raw bytes differ.
    hash_name = "sha1" if len(blob) == 40 else "sha256"
    oid = hashlib.new(hash_name, f"blob {len(raw_text)}\0".encode())
    oid.update(raw_text)
    if oid.hexdigest() != blob:
        committed = _git(root, "cat-file", "blob", blob)
        if normalized != committed.replace(b"\r\n", b"\n").replace(b"\r", b"\n"):
            raise RevisionConflictError("Working file differs from its Git blob")
    return normalized.decode("utf-8")


class GitTargetSnapshot(TargetSnapshot):
    branch: str
    dirty_paths: tuple[str, ...]
    sequencer: tuple[str, ...]


class GitCommitAdapter:
    supports_external_revert = True

    def __init__(
        self,
        repo_root: Path,
        *,
        allowed_paths: tuple[str, ...] | None = None,
        expected_branch: str | None = None,
        author_name: str = "Ancrel Bot",
        author_email: str = "ancrel@local",
        allow_no_verify: bool = False,
    ) -> None:
        self.repo_root = repo_root.resolve(strict=True)
        top = _git(self.repo_root, "rev-parse", "--show-toplevel").decode().rstrip("\n")
        if self.repo_root != Path(top).resolve():
            raise ValueError("repo_root must be the worktree root")
        self.git_dir = Path(
            _git(self.repo_root, "rev-parse", "--absolute-git-dir").decode().strip()
        )
        self.allowed_paths = allowed_paths
        for name in allowed_paths or ():
            _path(name)
        self.expected_branch = expected_branch
        self.author = ("-c", f"user.name={author_name}", "-c", f"user.email={author_email}")
        self.allow_no_verify = allow_no_verify

    def _scope(self, uri: str) -> tuple[str | None, str]:
        branch = None
        scope = uri
        if uri.startswith("git://"):
            encoded, sep, scope = uri[6:].partition("/")
            if not encoded or not sep:
                raise RevisionConflictError("Expected git://branch/scope")
            branch = unquote(encoded)
        if scope != ".":
            _path(scope)
        if self.allowed_paths is not None and not any(
            _within(scope, name) or _within(name, scope) for name in self.allowed_paths
        ):
            raise RevisionConflictError("Target outside configured Git scope")
        return branch, scope

    def _managed(self, path: str, scope: str) -> bool:
        return _within(path, scope) and (
            self.allowed_paths is None or any(_within(path, p) for p in self.allowed_paths)
        )

    def _scope_id(self, scope: str, branch: str) -> str:
        return digest(
            canonical([branch, scope, sorted(self.allowed_paths or ()), self.allowed_paths is None])
        )

    def _recorded_head(self, head: str, trailers: dict[str, str]) -> bool:
        release = trailers.get("Ancrel-Release-Id")
        if not release:
            return False
        ref = _ref(release, "Ancrel-Revert-Of" in trailers)
        recorded = _git(self.repo_root, "for-each-ref", "--format=%(objectname)", ref)
        return recorded.strip() == head.encode()

    def _files(
        self, root: Path, head: str, scope: str, branch: str, dirty: set[str] | None = None
    ) -> Bundle:
        files: Bundle = {}
        if head == _UNBORN:
            return files
        for entry in _git(root, "ls-tree", "-rz", head).split(b"\0"):
            if not entry:
                continue
            meta, raw = entry.split(b"\t", 1)
            path = os.fsdecode(raw)
            if not self._managed(path, scope):
                continue
            try:
                files[path] = _tracked_text(root, path, meta)
            except (OSError, UnicodeError, RevisionConflictError):
                if dirty is None:
                    raise
                dirty.add(path)
        trailers = _trailers(root, head)
        if trailers.get("Ancrel-Scope") == self._scope_id(scope, branch) and (
            root != self.repo_root or self._recorded_head(head, trailers)
        ):
            for name in json.loads(trailers.get("Ancrel-Tombstones", "[]")):
                _path(name)
                if self._managed(name, scope):
                    files.setdefault(name, None)
        return files

    @staticmethod
    def _destination(root: Path, name: str) -> Path:
        path = root
        for part in name.split("/"):
            path /= part
            if path.is_symlink() or path.is_junction():
                raise RevisionConflictError("Linked path", details={"path": name})
            if (path / ".git").exists():
                raise RevisionConflictError("Nested Git worktree", details={"path": name})
        return path

    def inspect_target(self, uri: str) -> GitTargetSnapshot:
        pin, scope = self._scope(uri)
        root = self.repo_root
        head = _git(root, "rev-parse", "--revs-only", "HEAD").decode().strip() or _UNBORN
        branch = _git(root, "branch", "--show-current").decode().strip()
        sequencer = tuple(
            p
            for p in (
                "MERGE_HEAD",
                "REBASE_HEAD",
                "CHERRY_PICK_HEAD",
                "REVERT_HEAD",
                "rebase-apply",
                "rebase-merge",
                "sequencer",
            )
            if (self.git_dir / p).exists()
        )
        # Disable rename folding so both names of a rename are reported.
        status = _git(
            root,
            "status",
            "--porcelain=v1",
            "-z",
            "--no-renames",
            "--untracked-files=all",
            "--ignore-submodules=none",
        )
        paths = {os.fsdecode(row[3:]) for row in status.split(b"\0") if row}
        # These index flags suppress cleanliness checks by Git.
        paths.update(
            os.fsdecode(row[2:])
            for row in _git(root, "ls-files", "-v", "-z").split(b"\0")
            if row and (row[:1].islower() or row.startswith(b"S "))
        )
        blocked = (
            bool(paths or sequencer)
            or not branch
            or pin not in (None, branch)
            or self.expected_branch not in (None, branch)
        )
        files = {} if blocked else self._files(root, head, scope, branch, dirty=paths)
        dirty = tuple(sorted(paths))
        blocked = blocked or bool(dirty)
        content = (
            canonical(["conflict", head, branch, dirty, sequencer]) if blocked else canonical(files)
        )
        return GitTargetSnapshot(
            digest=digest(content),
            version=head,
            branch=branch,
            conflicted=blocked,
            dirty_paths=dirty,
            sequencer=sequencer,
        )

    def _matches_head(
        self,
        snap: GitTargetSnapshot,
        scope: str,
        expected: str,
        release: str | None,
        reverting: bool | None,
    ) -> bool:
        if (
            snap.conflicted
            or snap.digest != expected
            or not snap.version
            or snap.version == _UNBORN
        ):
            return False
        trailers = _trailers(self.repo_root, snap.version)
        recorded = trailers.get("Ancrel-Release-Id")
        inverse = "Ancrel-Revert-Of" in trailers
        if (
            not recorded
            or release not in (None, recorded)
            or reverting not in (None, inverse)
            or trailers.get("Ancrel-Content-Digest") != expected
            or trailers.get("Ancrel-Scope") != self._scope_id(scope, snap.branch)
        ):
            return False
        return self._recorded_head(snap.version, trailers)

    def verify_applied(self, uri: str, expected_post_digest: str) -> bool:
        identity = commit_identity.get()
        return self._matches_head(
            self.inspect_target(uri),
            self._scope(uri)[1],
            expected_post_digest,
            identity.release_id if identity else None,
            identity.reverting if identity else None,
        )

    @contextmanager
    def _staging_tree(self, head: str) -> Iterator[Path]:
        with TemporaryDirectory() as temp:
            staging = Path(temp) / "staging"
            if head == _UNBORN:
                _git(self.repo_root, "worktree", "add", "--orphan", "-b", new_id(), str(staging))
            else:
                _git(
                    self.repo_root,
                    "worktree",
                    "add",
                    "--detach",
                    "--no-checkout",
                    str(staging),
                    head,
                )
            try:
                if head == _UNBORN:
                    # The initial commit lives only in this temporary worktree until published.
                    _git(staging, "symbolic-ref", "HEAD", "refs/worktree/ancrel-initial")
                else:
                    _git(staging, "reset", "--hard", head)
                yield staging
            finally:
                _git(self.repo_root, "worktree", "remove", "--force", str(staging))

    def _changes(self, scope: str, before: Bundle, after: Bundle) -> list[str]:
        spellings: dict[str, str] = {}
        for name in before.keys() | after:
            if not self._managed(name, scope):
                raise RevisionConflictError("Path outside approved scope", details={"path": name})
            file = self._destination(self.repo_root, name)
            if file.exists() and not file.is_dir() and before.get(name) is None:
                raise WritebackConflictHeldError(
                    "Untracked file occupies a target path", details={"dirty_paths": [name]}
                )
            if file.is_dir():
                raise RevisionConflictError("Path already occupied", details={"path": name})
            for parent in (file, *file.parents):
                if parent == self.repo_root:
                    break
                spelling = parent.relative_to(self.repo_root).as_posix()
                key = unicodedata.normalize("NFC", spelling).casefold()
                if spellings.setdefault(key, spelling) != spelling:
                    raise RevisionConflictError("Ambiguous path spelling", details={"path": name})
                if parent != file and (parent.is_file() or spelling in after):
                    raise RevisionConflictError("File used as a directory", details={"path": name})
        return sorted(name for name in before.keys() | after if before.get(name) != after.get(name))

    def _write(
        self, uri: str, expected: str, payload: bytes, revert: ExternalRevert | None = None
    ) -> ApplyResult:
        snap = self.inspect_target(uri)
        head = snap.version
        if snap.conflicted or not head or snap.digest != expected:
            raise WritebackConflictHeldError("Git target changed", details=snap.model_dump())
        scope = self._scope(uri)[1]
        if revert and (
            not self._matches_head(snap, scope, expected, revert.release_id, False)
            or _trailers(self.repo_root, head).get("Ancrel-Previous-Digest") != digest(payload)
        ):
            raise WritebackConflictHeldError("HEAD does not match the release and its preimage")
        before = self._files(self.repo_root, head, scope, snap.branch)
        after = _bundle(payload)
        changes = self._changes(scope, before, after)
        identity = commit_identity.get()
        release = revert.release_id if revert else identity.release_id if identity else new_id()
        trailers = {
            "Ancrel-Release-Id": release,
            "Ancrel-Content-Digest": digest(payload),
            "Ancrel-Previous-Digest": expected,
            "Ancrel-Scope": self._scope_id(scope, snap.branch),
        }
        if identity:
            trailers["Ancrel-Preview-Id"] = identity.preview_id
            if identity.operation_id and identity.trace_id:
                trailers.update(
                    {
                        "Ancrel-Operation-Id": identity.operation_id,
                        "Ancrel-Trace-Id": identity.trace_id,
                    }
                )
        if revert:
            trailers["Ancrel-Revert-Of"] = release
        tombstones = sorted(name for name, value in after.items() if value is None)
        if tombstones:
            trailers["Ancrel-Tombstones"] = canonical(tombstones).decode()
        if any(len(v.splitlines()) != 1 or v.strip() != v for v in trailers.values()):
            raise RevisionConflictError("Invalid Git trailer value")
        with self._staging_tree(head) as stage:
            base_tree = _git(stage, "mktree").decode().strip() if head == _UNBORN else head
            if revert:
                # HEAD is the exact release. Its parent preserves modes and original blob bytes.
                parent = _git(stage, "rev-parse", "--revs-only", "HEAD^") or _git(stage, "mktree")
                _git(stage, "read-tree", "--reset", "-u", parent.decode().strip())
            else:
                for name in changes:
                    path = self._destination(stage, name)
                    content = after.get(name)
                    if content is None:
                        path.unlink()
                    else:
                        path.parent.mkdir(parents=True, exist_ok=True)
                        path.write_bytes(content.encode())
                if changes:
                    _git(stage, "add", "--all", "--", *changes)
            approved_tree = _git(stage, "write-tree")
            msg = "Revert approved material" if revert else "Publish approved material"
            message = msg + "\n\n" + "\n".join(f"{k}: {v}" for k, v in trailers.items())
            bypass = ("--no-verify",) if self.allow_no_verify else ()
            hooks = _git(
                self.repo_root, "rev-parse", "--path-format=absolute", "--git-path", "hooks"
            )
            _git(
                stage,
                *self.author,
                "-c",
                "core.hooksPath=" + os.fsdecode(hooks).rstrip("\n"),
                "commit",
                "--allow-empty",
                *bypass,
                "-m",
                message,
            )
            # Hooks and clean filters may edit the index or the proposed message.
            changed = _git(stage, "diff", "--no-renames", "--name-only", "-z", base_tree, "HEAD")
            if (
                set(os.fsdecode(changed).split("\0")[:-1]) - set(changes)
                or approved_tree != _git(stage, "rev-parse", "HEAD^{tree}")
                or not trailers.items() <= _trailers(stage, "HEAD").items()
            ):
                raise RevisionConflictError("Git changed the approved commit")
            # Inspect a fresh checkout of the staged commit to include clean/smudge filters.
            _git(stage, "read-tree", "--reset", "HEAD")
            _git(stage, "checkout-index", "--all", "--force")
            if self._files(stage, "HEAD", scope, snap.branch) != after:
                raise RevisionConflictError("Git changed the approved material")
            commit = _git(stage, "rev-parse", "HEAD").decode().strip()
            self._publish(
                uri, snap, before, after, base_tree, commit, _ref(release, revert is not None)
            )
        return ApplyResult(post_digest=digest(payload))

    def _publish(
        self,
        uri: str,
        snap: GitTargetSnapshot,
        before: Bundle,
        after: Bundle,
        base_tree: str,
        commit: str,
        receipt_ref: str,
    ) -> None:
        # Prepare locks on the branch and receipt before touching the target checkout.
        # EOF aborts an uncommitted update-ref transaction, including on process death.
        root, old = self.repo_root, snap.version
        assert old is not None
        ref = "refs/heads/" + snap.branch
        change = f"create {ref} {commit}" if old == _UNBORN else f"update {ref} {commit} {old}"
        update = f"start\n{change}\ncreate {receipt_ref} {commit}\nprepare\n"
        command = [
            "git",
            "-C",
            str(root),
            *self.author,
            "update-ref",
            "--stdin",
            "-m",
            "Ancrel conditional writeback",
        ]
        with (
            TemporaryFile() as errors,
            subprocess.Popen(
                command,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=errors,
                env=_git_environment(),
            ) as transaction,
        ):
            replies = transaction.stdout
            assert transaction.stdin and replies

            def expect(reply: bytes) -> None:
                if replies.readline() != reply:
                    errors.seek(0)
                    raise WritebackConflictHeldError(
                        "Git ref transaction failed",
                        details={"stderr": errors.read().decode(errors="replace").strip()},
                    )

            try:
                transaction.stdin.write(update.encode())
                transaction.stdin.flush()
                expect(b"start: ok\n")
                expect(b"prepare: ok\n")
                if self.inspect_target(uri) != snap:
                    raise WritebackConflictHeldError("Git target moved during commit preparation")
                self._changes(self._scope(uri)[1], before, after)
                # Two-tree checkout refuses overlapping local edits and untracked obstructions.
                _git(root, "read-tree", "-u", "-m", base_tree, commit)
                try:
                    transaction.stdin.write(b"commit\n")
                    transaction.stdin.flush()
                    expect(b"commit: ok\n")
                except (OSError, WritebackConflictHeldError):
                    # Lost acknowledgement is possible. Undo only our own checkout when
                    # the original ref still stands. Git preserves overlapping work edits.
                    current = _git(root, "rev-parse", "--revs-only", "HEAD").decode().strip()
                    if (current or _UNBORN) == old:
                        _git(root, "read-tree", "-u", "-m", commit, base_tree)
                    raise
            finally:
                transaction.stdin.close()

    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        with file_lock(self.git_dir / "ancrel-writeback.lock"):
            return self._write(uri, expected_digest, payload)

    def revert_external(self, request: ExternalRevert, previous_payload: bytes) -> ApplyResult:
        with file_lock(self.git_dir / "ancrel-writeback.lock"):
            return self._write(
                request.target_uri, request.expected_target_digest, previous_payload, revert=request
            )
