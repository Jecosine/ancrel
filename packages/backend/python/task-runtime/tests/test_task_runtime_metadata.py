import json

import pytest
from ancrel_task_runtime.export import manifest
from referencing.exceptions import Unresolvable

from test_support import ROOT, offline_validator, schema_validator


@pytest.mark.parametrize(
    ("schema_name", "file_name"),
    [
        ("catalog-descriptor.v1.json", "catalog/items/be.task-runtime.json"),
        ("backend-export.v1.json", "packages/backend/python/task-runtime/ancrel.export.json"),
    ],
)
def test_published_metadata(schema_name: str, file_name: str) -> None:
    validator = schema_validator(schema_name)
    item_path = ROOT / file_name
    item = json.loads(item_path.read_text())
    validator.validate(item)
    if schema_name == "backend-export.v1.json":
        assert item == manifest(item_path.parent)


def test_offline_validation_checks_formats_and_refuses_external_refs() -> None:
    check = offline_validator({"type": "string", "format": "date-time"})
    assert not check.is_valid("not a timestamp")
    with pytest.raises(Unresolvable):
        offline_validator({"$ref": "https://invalid.example/unregistered"}).validate({})
