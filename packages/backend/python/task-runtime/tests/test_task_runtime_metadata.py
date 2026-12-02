import json
from pathlib import Path

import pytest
from ancrel_task_runtime.export import manifest
from jsonschema import Draft202012Validator
from referencing import Registry, Resource


@pytest.mark.parametrize(
    ("schema_name", "file_name"),
    [
        ("catalog-descriptor.v1.json", "catalog/items/be.task-runtime.json"),
        ("backend-export.v1.json", "packages/backend/python/task-runtime/ancrel.export.json"),
    ],
)
def test_published_metadata(schema_name: str, file_name: str) -> None:
    root = Path(__file__).resolve().parents[5]
    registry = Registry().with_resources(
        (schema.name, Resource.from_contents(json.loads(schema.read_text())))
        for schema in (root / "schemas").glob("*.json")
        if schema.name.endswith(".v1.json")
    )
    validator = Draft202012Validator(
        json.loads((root / "schemas" / schema_name).read_text()), registry=registry
    )
    item_path = root / file_name
    item = json.loads(item_path.read_text())
    validator.validate(item)
    if schema_name == "backend-export.v1.json":
        assert item == manifest(item_path.parent)
