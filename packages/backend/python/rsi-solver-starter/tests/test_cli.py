import ast
import json
import subprocess
import sys
from pathlib import Path

import httpx
import jsonschema
from ancrel_rsi_solver_starter import cli
from ancrel_rsi_solver_starter.export import manifest

ROOT = Path(__file__).resolve().parents[5]


def test_cli_has_zero_sqlite3_imports() -> None:
    for node in ast.walk(ast.parse(Path(cli.__file__).read_text())):
        if isinstance(node, ast.ImportFrom):
            assert node.module != "sqlite3"
        if isinstance(node, ast.Import):
            assert "sqlite3" not in [a.name for a in node.names]
    subprocess.run(
        [
            sys.executable,
            "-I",
            "-c",
            "import sys; from ancrel_rsi_solver_starter.cli import execute; "
            "execute(['--help']); assert 'sqlite3' not in sys.modules",
        ],
        check=True,
    )


def test_http_envelopes_and_exit_codes() -> None:
    calls = []

    def reply(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("experiments"):
            return httpx.Response(
                503, json={"code": "SANDBOX_CAPABILITY_UNAVAILABLE", "message": "Runner offline"}
            )
        return httpx.Response(200, json={"draft_id": "sample"})

    with httpx.Client(transport=httpx.MockTransport(reply)) as http:
        ok = cli.execute(["draft", "open", "--idempotency-key", "same", "--if-match", "base"], http)
        refused = cli.execute(["experiment", "run", "--max-evaluations", "4"], http)
        usage = cli.execute(["draft", "show"], http)
    assert [r["exitCode"] for r in (ok, refused, usage)] == [0, 1, 2]
    assert refused["error"]["code"] == "SANDBOX_CAPABILITY_UNAVAILABLE"
    assert calls[0].headers["idempotency-key"] == "same" and calls[0].headers["if-match"] == "base"
    assert calls[0].url.path == "/api/v1/drafts" and calls[0].headers["traceparent"]
    assert json.loads(calls[1].content) == {"max_evaluations": 4}
    schema = json.loads((ROOT / "schemas/cli-envelope.v1.json").read_text())
    for record in (ok, refused, usage):
        jsonschema.validate(record, schema)


def test_skill_is_byte_identical_and_export_matches() -> None:
    skill = Path(cli.__file__).parent / "skills/solver-starter/SKILL.md"
    assert skill.read_bytes() == (ROOT / "examples/be.rsi-solver-starter/SKILL.md").read_bytes()
    assert cli.execute(["skill"])["data"]["markdown"] == skill.read_text()
    assert manifest()["entrypoint"] == "ancrel_rsi_solver_starter.cli:main"
