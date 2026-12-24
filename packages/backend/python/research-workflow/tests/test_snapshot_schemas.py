"""Validate the offline snapshot bundle independently of the TS reader."""

import json
from hashlib import sha256
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

SCHEMAS = Path(__file__).resolve().parents[5] / "schemas"
VECTORS = SCHEMAS / "golden-vectors/research-v1"
NAMES = ("snapshot-ref", "region-snapshot", "check-receipt", "snapshot-status")
BUNDLE = {name: json.loads((SCHEMAS / f"{name}.v1.json").read_bytes()) for name in NAMES}
REGISTRY = Registry().with_resources(
    (doc["$id"], Resource.from_contents(doc)) for doc in BUNDLE.values()
)


def _unique(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON member")
    return result


def test_duplicate_members_rejected_before_validation() -> None:
    with pytest.raises(ValueError, match="Duplicate JSON member"):
        json.loads('{"target":{"version":"r1","version":"r2"}}', object_pairs_hook=_unique)


@pytest.mark.parametrize("name", NAMES)
def test_snapshot_contract(name: str) -> None:
    doc = BUNDLE[name]
    Draft202012Validator.check_schema(doc)
    check = Draft202012Validator(doc, registry=REGISTRY, format_checker=FormatChecker())
    vectors = json.loads((VECTORS / f"{name}.json").read_bytes())
    assert vectors["schema"] == doc["$id"]
    for kind, record in zip(vectors["recordKinds"], vectors["records"], strict=True):
        assert doc["$ref"] == f"#/$defs/{kind}"
        check.validate(record)
    for case in vectors["extraValid"]:
        check.validate(case["payload"])
    for case in vectors["negative"]:
        assert not check.is_valid(case["payload"]), case["reason"]


def test_original_bytes() -> None:
    raw = (VECTORS / "lines.json").read_bytes()
    snapshot = json.loads(raw, object_pairs_hook=_unique)
    assert snapshot == json.loads((VECTORS / "region-snapshot.json").read_bytes())["records"][0]
    ref = json.loads((VECTORS / "snapshot-ref.json").read_bytes())["records"][0]
    assert sha256(raw).hexdigest() == ref["target"]["content_digest"]
    for asset, edge in zip(snapshot["assets"], ref["inputs"], strict=True):
        data = (VECTORS / (asset["asset_id"] + ".pbm")).read_bytes()
        assert sha256(data).hexdigest() == asset["content_digest"] == edge["pin"]["content_digest"]
    check = json.loads((VECTORS / "check-receipt.json").read_bytes())["records"][0]
    assert check["artifact_digests"]["lines"] == ref["target"]["content_digest"]


def test_normalized_exif_vectors() -> None:
    vector = json.loads((VECTORS / "exif-orientations.json").read_bytes())
    w, h = vector["rawWidth"], vector["rawHeight"]
    x, y = vector["rawPoint"]["x"], vector["rawPoint"]["y"]
    expected = {
        3: (w, h, w - x, h - y),
        6: (h, w, h - y, x),
        8: (h, w, y, w - x),
    }
    cases = {case["exif"]: case for case in vector["cases"]}
    assert set(cases) == set(range(1, 9))
    for orientation, result in expected.items():
        case = cases[orientation]
        point = case["point"]
        assert (case["width_px"], case["height_px"], point["x"], point["y"]) == result


def test_review_examples() -> None:
    vectors = json.loads((VECTORS / "region-snapshot.json").read_bytes())
    samples = {case["id"]: case["payload"] for case in vectors["extraValid"]}
    for name in ("model-draft", "single-side", "objective"):
        assert samples[name] == json.loads((VECTORS / f"{name}.json").read_bytes())
    draft = samples["model-draft"]["assertions"][0]
    assert draft["author_kind"] == "model" and draft["human_confirmed"] is False
    single = samples["single-side"]
    (box,) = single["shapes"]
    assert box["type"] == "bbox" and single["assertions"][0]["target_id"] == box["id"]
    assert "caption" not in single and "recorded_at" not in single["assets"][0]
    assert "stance" not in samples["objective"]["assertions"][0]


@pytest.mark.parametrize("kind", ["bbox", "pair-link", "assertion"])
def test_authorship_is_required(kind: str) -> None:
    snapshot = json.loads((VECTORS / "lines.json").read_bytes())
    record = (
        snapshot["assertions"][0]
        if kind == "assertion"
        else next(shape for shape in snapshot["shapes"] if shape["type"] == kind)
    )
    check = Draft202012Validator(BUNDLE["region-snapshot"], registry=REGISTRY)
    for key, invalid in (("author_kind", "person"), ("human_confirmed", 1)):
        original = record.pop(key)
        assert not check.is_valid(snapshot)
        record[key] = invalid
        assert not check.is_valid(snapshot)
        record[key] = original
