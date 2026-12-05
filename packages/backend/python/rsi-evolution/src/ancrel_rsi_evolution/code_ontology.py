"""Scoped source bundles with Python and native-code safety checks."""

import ast
from pathlib import Path

from .file_ontology import FileContentValidator, ScopedFileOntologyAdapter
from .models import CodeMutationDiagnostic, ScopedCodePolicy

NativeSafetyHook = FileContentValidator
_NATIVE_SOURCE = {".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx", ".rs"}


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


class ScopedCodeOntologyAdapter(ScopedFileOntologyAdapter):
    def __init__(
        self,
        root: Path,
        *,
        policy: ScopedCodePolicy,
        native_safety_hook: NativeSafetyHook | None = None,
    ) -> None:
        self._native_safety_hook = native_safety_hook
        super().__init__(root, policy=policy, validators=(self._check_source,))

    def _check_source(self, path: str, text: str) -> tuple[CodeMutationDiagnostic, ...]:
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
