import json
from pathlib import Path
from unittest.mock import patch

import pytest
from ancrel_rsi_evolution import model_provider as wire
from jsonschema import Draft202012Validator, FormatChecker
from pydantic import ValidationError

schemas = Path(__file__).resolve().parents[5] / "schemas"
schema = json.loads((schemas / "model-provider.v1.json").read_text())
cases = json.loads((schemas / "model-provider.fixtures.json").read_text())
formats = FormatChecker(["uri", "date-time"])


@pytest.mark.parametrize("case", cases, ids=[c["type"] for c in cases])
def test_wire(case: dict[str, object]) -> None:
    name = str(case["type"])
    record = getattr(wire, name)
    validator = Draft202012Validator(
        {"$defs": schema["$defs"], "$ref": "#/$defs/" + name}, format_checker=formats
    )
    data = case["value"]
    assert validator.is_valid(data) == case["valid"]
    if case["valid"]:
        assert record.model_validate(data).round_trip() == data
    else:
        with pytest.raises(ValidationError):
            record.model_validate(data)


@pytest.mark.parametrize("ip", ["127.0.0.1", "10.0.0.1", "::1", "169.254.169.254", "224.0.0.1"])
def test_guard(ip: str) -> None:
    url = "https://gateway.example/v1"
    with (
        patch(
            "socket.getaddrinfo",
            return_value=[(0, 0, 0, "", ("1.1.1.1", 443)), (0, 0, 0, "", (ip, 443))],
        ),
        pytest.raises(ValueError),
    ):
        wire.outbound_address(url, frozenset({url}))
