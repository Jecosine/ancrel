"""Repository fixtures shared by the five test suites, never shipped in a wheel."""

import json
import shutil
from collections.abc import Iterator
from contextlib import contextmanager
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

ROOT = next(
    root
    for root in Path(__file__).resolve().parents
    if (root / "schemas/rsi-task.v1.json").is_file()
)
SCHEMAS = ROOT / "schemas"


def copy_example(name: str, destination: Path) -> Path:
    source = ROOT / "examples" / name
    return shutil.copytree(source, destination, ignore=shutil.ignore_patterns("__pycache__"))


@contextmanager
def sealed_example(name: str, destination: Path) -> Iterator[Path]:
    directory = copy_example(name, destination)
    for path in directory.iterdir():
        path.chmod(0o444)
    directory.chmod(0o555)
    try:
        yield directory
    finally:
        directory.chmod(0o700)


@cache
def _registry() -> Registry:
    # Registry() has no network retriever. Resolve only checked-in, relative $ids.
    registry = Registry()
    for path in SCHEMAS.glob("*.v1.json"):
        schema = json.loads(path.read_bytes())
        assert schema["$id"] == path.name
        registry = registry.with_resource(path.name, Resource.from_contents(schema))
    return registry


def offline_validator(schema: dict[str, Any]) -> Draft202012Validator:
    return Draft202012Validator(schema, registry=_registry(), format_checker=FormatChecker())


def schema_validator(name: str) -> Draft202012Validator:
    return offline_validator({"$ref": name})
