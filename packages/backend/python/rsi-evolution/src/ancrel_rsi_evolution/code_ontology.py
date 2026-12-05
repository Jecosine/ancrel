"""Scoped, LF-normalized UTF-8 source bundles, keyed by workspace-relative POSIX path."""

import ast
import difflib
import hashlib
import os
import stat
import unicodedata
from collections.abc import Callable, Mapping
from fnmatch import fnmatchcase
from functools import cache
from pathlib import Path, PureWindowsPath
from typing import Self

from ancrel_rsi_kernel.models import UnifiedDiffPayload
from ancrel_rsi_kernel.storage import canonical, digest
from ancrel_task_runtime.models import JsonObject, Sha256
from pydantic import TypeAdapter

from .errors import ImmutablePathViolationError
from .models import CodeMutationDiagnostic, ScopedCodePolicy, ScopedDiffResult

_OBJECT = TypeAdapter(JsonObject)
NativeSafetyHook = Callable[[str, str], tuple[CodeMutationDiagnostic, ...]]
_NATIVE_SOURCE = {".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx", ".rs"}


def _glob(path: str, pattern: str) -> bool:
    names, parts = path.split("/"), pattern.split("/")

    @cache
    def match(i: int, j: int) -> bool:
        if j == len(parts):
            return i == len(names)
        if parts[j] == "**":
            return match(i, j + 1) or (i < len(names) and match(i + 1, j))
        return i < len(names) and fnmatchcase(names[i], parts[j]) and match(i + 1, j + 1)

    return match(0, 0)


def _matches(path: str, globs: tuple[str, ...]) -> bool:
    return any(_glob(path, pattern) for pattern in globs)


def _path_name(path: str) -> None:
    if (
        any(p in ("", ".", "..") for p in path.split("/"))
        or PureWindowsPath(path).drive
        or "\\" in path
        or any(ord(c) < 32 or ord(c) == 127 for c in path)
    ):
        raise ImmutablePathViolationError("Unsafe workspace-relative path", details={"path": path})


def _lf(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _raise_os(error: OSError) -> None:
    raise ImmutablePathViolationError("Cannot inspect workspace entry") from error


def _workspace(
    root: Path, immutable_globs: tuple[str, ...], requested: set[str]
) -> tuple[str, set[str], dict[str, str]]:
    hashes: dict[str, str] = {}
    entries: set[str] = set()
    originals: dict[str, str] = {}
    if root.is_symlink() or not root.is_dir():
        raise ImmutablePathViolationError("Workspace root must be a directory")
    try:
        for folder, directories, files, fd in os.fwalk(root, onerror=_raise_os):
            for name in (*directories, *files):
                path = (Path(folder) / name).relative_to(root).as_posix()
                _path_name(path)
                entries.add(path)
                mode = os.stat(name, dir_fd=fd, follow_symlinks=False).st_mode
                if stat.S_ISDIR(mode):
                    continue
                if not stat.S_ISREG(mode):
                    raise ImmutablePathViolationError(
                        "Expected a regular file", details={"path": path}
                    )
                immutable = _matches(path, immutable_globs)
                if immutable or path in requested:
                    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
                    with os.fdopen(os.open(name, flags, dir_fd=fd), "rb") as stream:
                        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                            raise ImmutablePathViolationError("Immutable entry changed type")
                        if path in requested:
                            raw = stream.read()
                            originals[path] = _lf(raw.decode("utf-8"))
                            if immutable:
                                hashes[path] = hashlib.sha256(raw).hexdigest()
                        else:
                            hashes[path] = hashlib.file_digest(stream, "sha256").hexdigest()
    except OSError as error:
        _raise_os(error)
    return digest(canonical(hashes)), entries, originals


def _symbol(node: ast.expr) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return f"{_symbol(node.value)}.{node.attr}"
    return ""


def _diagnose(path: str, source: str, policy: ScopedCodePolicy) -> list[CodeMutationDiagnostic]:
    try:
        raw = source.encode("utf-8")
        tree = ast.parse(raw, filename=path)
        # Parsing alone accepts statements that cannot occur at the module level.
        compile(tree, path, "exec", dont_inherit=True)
    except (SyntaxError, ValueError, RecursionError) as error:
        return [
            CodeMutationDiagnostic(
                code="syntax_error",
                path=path,
                message=str(error),
                line=error.lineno if isinstance(error, SyntaxError) else None,
            )
        ]
    issues = []
    aliases: dict[str, set[str]] = {}
    for node in ast.walk(tree):
        if not isinstance(node, ast.Import | ast.ImportFrom):
            continue
        prefix = node.module if isinstance(node, ast.ImportFrom) else ""
        for item in node.names:
            name = f"{prefix}.{item.name}" if prefix else item.name
            bound = item.asname or item.name.split(".")[0]
            target = name if item.asname or prefix else bound
            aliases.setdefault(bound, set()).add(target)
            if any(name == mod or name.startswith(mod + ".") for mod in policy.forbidden_imports):
                issues.append(
                    CodeMutationDiagnostic(
                        code="forbidden_import",
                        path=path,
                        message=f"Forbidden import {name}",
                        line=node.lineno,
                    )
                )
    for call in ast.walk(tree):
        if not isinstance(call, ast.Call):
            continue
        symbol = _symbol(call.func)
        root, dot, rest = symbol.partition(".")
        names = {symbol, *(alias + dot + rest for alias in aliases.get(root, ()))}
        if any(
            name in policy.forbidden_calls or name.split(".")[-1] in policy.forbidden_calls
            for name in names
        ):
            issues.append(
                CodeMutationDiagnostic(
                    code="forbidden_call",
                    path=path,
                    message=f"Forbidden call {symbol}",
                    line=call.lineno,
                )
            )
    return issues


def _patch(path: str, old: str | None, new: str | None) -> str:
    before = "a/" + path if old is not None else "/dev/null"
    after = "b/" + path if new is not None else "/dev/null"

    def lines(text: str | None) -> list[str]:
        parts = (text or "").split("\n")
        return [p + "\n" for p in parts[:-1]] + ([parts[-1]] if parts[-1] else [])

    diff = difflib.unified_diff(lines(old), lines(new), fromfile=before, tofile=after)
    result = "".join(
        line if line.endswith("\n") else line + "\n\\ No newline at end of file\n" for line in diff
    )
    if result:
        return result
    # Empty additions/deletions have no unified hunk. Git represents them with a mode header.
    mode = "new file" if old is None else "deleted file"
    return f"diff --git a/{path} b/{path}\n{mode} mode 100644\n"


class ScopedCodeOntologyAdapter:
    def __init__(
        self,
        root: Path,
        *,
        policy: ScopedCodePolicy,
        native_safety_hook: NativeSafetyHook | None = None,
    ) -> None:
        if root.is_symlink() or not root.is_dir():
            raise ImmutablePathViolationError("Workspace root must be a directory")
        self.root = root.resolve(strict=True)
        self.policy = policy
        self._native_safety_hook = native_safety_hook
        self._entries(set())

    @staticmethod
    def immutable_manifest(root: Path, immutable_globs: tuple[str, ...]) -> Sha256:
        return _workspace(root, immutable_globs, set())[0]

    @classmethod
    def from_workspace(cls, root: Path, *, policy: ScopedCodePolicy) -> Self:
        return cls(root, policy=policy)

    def _entries(self, requested: set[str]) -> tuple[set[str], dict[str, str]]:
        digest, entries, originals = _workspace(self.root, self.policy.immutable_globs, requested)
        if digest != self.policy.immutable_manifest_sha256:
            raise ImmutablePathViolationError(
                "Workspace differs from the pinned immutable manifest"
            )
        return entries, originals

    def is_mutable(self, path: str) -> bool:
        _path_name(path)
        return _matches(path, self.policy.mutable_globs) and not _matches(
            path, self.policy.immutable_globs
        )

    def _files(
        self, payload: JsonObject, entries: set[str], originals: dict[str, str]
    ) -> dict[str, str]:
        names: dict[str, str] = {}
        for name in entries:
            alias = unicodedata.normalize("NFC", name).casefold()
            if names.setdefault(alias, name) != name:
                raise ImmutablePathViolationError("Workspace contains ambiguous path spellings")
        files: dict[str, str] = {}
        for path, value in sorted(payload.items()):
            _path_name(path)
            if not isinstance(value, str):
                raise ValueError(f"Expected UTF-8 source text for {path}")
            current = self.root
            for part in path.split("/"):
                current /= part
                name = current.relative_to(self.root).as_posix()
                alias = unicodedata.normalize("NFC", name).casefold()
                if names.setdefault(alias, name) != name or current.is_symlink():
                    raise ImmutablePathViolationError(
                        "Ambiguous or linked path", details={"path": path}
                    )
                if name != path and (name in payload or current.is_file()):
                    raise ImmutablePathViolationError(
                        "File used as a directory", details={"path": path}
                    )
            if current.is_dir() or not current.resolve().is_relative_to(self.root.resolve()):
                raise ImmutablePathViolationError("Invalid file path", details={"path": path})
            files[path] = _lf(value)
            if not self.is_mutable(path):
                # Read only a named, in-root regular file, never a candidate-supplied link.
                if files[path] != originals.get(path):
                    raise ImmutablePathViolationError(
                        "Read-only path differs", details={"path": path}
                    )
        return files

    def normalize(self, files: Mapping[str, bytes]) -> JsonObject:
        payload: JsonObject = {}
        for name, raw in files.items():
            _path_name(name)
            payload[name] = raw.decode("utf-8")
        return self._checked(payload)

    def _diagnostics(self, path: str, text: str) -> tuple[CodeMutationDiagnostic, ...]:
        if path.endswith(".py"):
            return tuple(_diagnose(path, text, self.policy))
        if Path(path).suffix.lower() in _NATIVE_SOURCE:
            if self._native_safety_hook:
                return self._native_safety_hook(path, text)
            return (
                CodeMutationDiagnostic(
                    code="native_hook_required",
                    path=path,
                    message="Native source changes require a host static safety hook",
                ),
            )
        return ()

    def _inspect_payload(
        self, payload: JsonObject
    ) -> tuple[JsonObject, list[CodeMutationDiagnostic]]:
        entries, originals = self._entries(set(payload))
        files = self._files(payload, entries, originals)
        diagnostics = [
            issue
            for path, text in files.items()
            if self.is_mutable(path) and text != originals.get(path)
            for issue in self._diagnostics(path, text)
        ]
        return dict(files), diagnostics

    def validate(self, payload: JsonObject) -> list[str]:
        _, diagnostics = self._inspect_payload(payload)
        return [issue.model_dump_json() for issue in diagnostics]

    def _checked(self, payload: JsonObject) -> JsonObject:
        files, diagnostics = self._inspect_payload(payload)
        if diagnostics:
            raise ImmutablePathViolationError(
                "Static source checks failed",
                details={"diagnostics": [issue.model_dump(mode="json") for issue in diagnostics]},
            )
        return files

    def serialize(self, payload: JsonObject) -> bytes:
        return canonical(self._checked(payload))

    def deserialize(self, data: bytes) -> JsonObject:
        return self._checked(_OBJECT.validate_json(data, strict=True))

    def compute_digest(self, payload: JsonObject) -> str:
        return digest(self.serialize(payload))

    def inspect_diff(self, base: JsonObject, candidate: JsonObject) -> ScopedDiffResult:
        workspace = self._entries(base.keys() | candidate)
        before, after = self._files(base, *workspace), self._files(candidate, *workspace)
        changed = tuple(sorted(p for p in before.keys() | after if before.get(p) != after.get(p)))
        if len(changed) > self.policy.max_changed_files:
            raise ImmutablePathViolationError("Too many changed files")
        patches = []
        diagnostics: list[CodeMutationDiagnostic] = []
        size = 0
        for path in changed:
            if not self.is_mutable(path):
                raise ImmutablePathViolationError("Read-only path changed", details={"path": path})
            patch = _patch(path, before.get(path), after.get(path))
            size += len(patch.encode())
            if size > self.policy.max_diff_bytes:
                raise ImmutablePathViolationError("Diff exceeds the configured byte limit")
            patches.append(patch)
            if path in after:
                diagnostics.extend(self._diagnostics(path, after[path]))
        return ScopedDiffResult(
            changed_paths=changed,
            diagnostics=tuple(diagnostics),
            patch=None if diagnostics else UnifiedDiffPayload(diff="".join(patches)),
        )

    def compute_diff(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload:
        result = self.inspect_diff(base, candidate)
        if result.patch is None:
            raise ImmutablePathViolationError(
                "Static source checks failed",
                details={
                    "diagnostics": [issue.model_dump(mode="json") for issue in result.diagnostics]
                },
            )
        return result.patch
