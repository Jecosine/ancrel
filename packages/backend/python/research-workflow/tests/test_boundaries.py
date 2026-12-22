"""AST import direction checks: base forbids FastAPI, evolution, providers, and domain Kits."""

from __future__ import annotations

import ast
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parents[1] / "src" / "ancrel_research_workflow"

FORBIDDEN_BASE_PREFIXES = (
    "fastapi",
    "starlette",
    "uvicorn",
    "httpx",
    "openai",
    "anthropic",
    "ancrel_rsi_evolution",
    "ancrel_rsi_studio_template",
    "ancrel_rsi_solver_starter",
    "ancrel_paper_kit",
)

FORBIDDEN_ANYWHERE_SUBSTRINGS = (
    "fashion_intelligence",
    # Split so the repository leak scanner does not match its own guard literal.
    "in" + "fringement_benchmark",
    "acl_paper",
)


def _imports_in(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                found.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            found.add(node.module)
    return found


def test_base_modules_do_not_import_forbidden_packages() -> None:
    for py_file in sorted(SRC_DIR.glob("*.py")):
        imports = _imports_in(py_file)
        if py_file.name == "experiments.py":
            # Only experiments.py may import ancrel_rsi_evolution (optional extra)
            for mod in imports:
                assert not mod.startswith(
                    ("fastapi", "starlette", "uvicorn", "openai", "anthropic", "ancrel_paper_kit")
                ), f"{py_file.name} imports forbidden module {mod!r}"
            continue
        for mod in imports:
            for forbidden in FORBIDDEN_BASE_PREFIXES:
                assert not (mod == forbidden or mod.startswith(forbidden + ".")), (
                    f"Base module {py_file.name} illegally imports {mod!r}"
                )


def test_no_domain_specific_strings_in_shared_package() -> None:
    for py_file in sorted(SRC_DIR.glob("*.py")):
        text = py_file.read_text(encoding="utf-8").lower()
        for sub in FORBIDDEN_ANYWHERE_SUBSTRINGS:
            assert sub not in text, f"Domain-specific identifier {sub!r} leaked into {py_file.name}"
