import ast
import asyncio
import concurrent.futures
import json
from datetime import datetime, timedelta
from importlib.resources import files
from pathlib import Path
from typing import Any

import httpx
import pytest
from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError, HumanApprovalRequiredError
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_studio_template import cli
from ancrel_rsi_studio_template.adapters.commit import TARGET
from ancrel_rsi_studio_template.adapters.ontology import PromptOntologyAdapter, synthesize
from ancrel_rsi_studio_template.app import ScopedMCP, create_app, event_frames
from ancrel_rsi_studio_template.export import manifest
from ancrel_rsi_studio_template.preview_kernel import SCOPE
from ancrel_rsi_studio_template.preview_runtime import PreviewRuntime
from ancrel_task_runtime.models import CreateTaskRequest, TransitionCommand
from fastapi.testclient import TestClient

from test_support import ROOT, schema_validator
from test_support.vectors import records

from .conftest import ENVELOPE, SilentNotifier, StudioClock, installed_cli

API = "/api/v1"


def run(client: httpx.Client, *words: str) -> dict[str, Any]:
    result = cli.execute(words, client)
    ENVELOPE.validate(result)
    return result


def test_cli_success_and_waiting_then_resume(
    client: TestClient, capsys: pytest.CaptureFixture[str]
) -> None:
    fixtures = records("01")
    success_vector = fixtures["Envelope.success"]
    waiting_vector = fixtures["Envelope.WAITING_INPUT"]
    scopes = run(client, "scope", "--json")
    for key in ("schemaVersion", "exitCode", "ok", "diagnostics"):
        assert scopes[key] == success_vector[key]
    draft = run(client, "draft", "open")["data"]
    waiting = run(
        client,
        "eval",
        "run",
        "--draft-id",
        draft["draft_id"],
        "--ask",
        "--idempotency-key",
        "start",
    )
    for key in ("ok", "exitCode", "command", "diagnostics"):
        assert waiting[key] == waiting_vector[key]
    for key in ("code", "retryable"):
        assert waiting["error"][key] == waiting_vector["error"][key]
    assert waiting["receipt"]["state"] == "waiting_input"
    assert waiting["next"]["action"] == waiting_vector["next"]["action"]
    assert (
        run(
            client,
            "eval",
            "run",
            "--draft-id",
            draft["draft_id"],
            "--ask",
            "--idempotency-key",
            "start",
        )
        == waiting
    )
    assert (
        run(
            client,
            "intervention",
            "respond",
            waiting["data"]["intervention_id"],
            "--response",
            "continue",
        )["error"]["code"]
        == "HUMAN_APPROVAL_REQUIRED"
    )
    answered = run(client, *waiting["next"]["command_template"].split()[1:])
    assert answered["receipt"]["state"] == "succeeded"
    assert answered["data"]["evaluation"]["verdict"] == "failed"
    task = answered["receipt"]["task_id"]
    all_events = run(client, "task", "events", task)["data"]["events"]
    assert [e["type"] for e in all_events] == [
        "state_changed",
        "state_changed",
        "intervention_opened",
        "intervention_resolved",
        "terminal",
    ]
    tail = run(client, "task", "events", task, "--follow", "--after-seq", "2")
    assert tail["data"]["last_seq"] == 5
    assert [json.loads(line) for line in capsys.readouterr().out.splitlines()] == all_events[2:]
    response = client.get(
        API + f"/tasks/{task}/events?after_seq=1",
        headers={"Accept": "text/event-stream", "Last-Event-ID": "4"},
    )
    assert response.text.startswith("id: 5\nevent: terminal\n")
    assert response.text.count("event: ") == 1
    assert (
        client.get(API + f"/tasks/{task}/events", headers={"X-Scope": "other"}).status_code == 403
    )


def test_idempotent_conflict_vectors(client: TestClient) -> None:
    fixtures = records("02")
    mismatch_vector = fixtures["Envelope.IDEMPOTENCY_MISMATCH"]
    revision_vector = fixtures["Envelope.REVISION_CONFLICT"]
    opened = run(client, "draft", "open")["data"]
    base = opened["base_revision"]
    patch = [
        "draft",
        "patch",
        opened["draft_id"],
        "--if-match",
        base,
        "--expected-draft-revision",
        "1",
    ]
    body = json.dumps({"bundle": synthesize(opened["bundle"])})
    first = run(client, *patch, "--idempotency-key", "save", "--body", body)
    assert run(client, *patch, "--idempotency-key", "save", "--body", body) == first
    assert first["data"]["draft_revision"] == 2
    mismatch = run(
        client,
        *patch,
        "--idempotency-key",
        "save",
        "--body",
        json.dumps({"bundle": opened["bundle"]}),
    )
    conflict = run(client, *patch, "--body", body)
    for result, vector in [(mismatch, mismatch_vector), (conflict, revision_vector)]:
        assert result["exitCode"] == vector["exitCode"]
        assert result["error"]["code"] == vector["error"]["code"]
        assert result["next"] == vector["next"]
        assert result["error"]["details"].keys() >= vector["error"]["details"].keys()
    assert run(client, "draft", "diff", opened["draft_id"])["data"]["diff"]
    assert run(client, "draft", "show", opened["draft_id"])["data"]["draft_revision"] == 2
    assert (
        client.patch(
            API + "/drafts/" + opened["draft_id"],
            json={"bundle": opened["bundle"], "expected_draft_revision": 2},
        ).status_code
        == 422
    )


def test_racing_patches(client: TestClient) -> None:
    opened = run(client, "draft", "open")["data"]

    def patch(value: str) -> int:
        data = {
            "expected_draft_revision": 1,
            "base_revision": opened["base_revision"],
            "bundle": {**opened["bundle"], "system.md": value},
        }
        return client.patch(API + "/drafts/" + opened["draft_id"], json=data).status_code

    with concurrent.futures.ThreadPoolExecutor() as pool:
        assert sorted(pool.map(patch, ["first", "second"])) == [200, 409]


@pytest.mark.parametrize("profile", ["not_evaluated", "untrusted"])
def test_publish_ack_and_distinct_rollbacks(
    client: TestClient, tmp_path: Path, profile: str
) -> None:
    target = tmp_path / TARGET
    target.parent.mkdir()
    target.write_bytes(b"previous")
    opened = run(client, "draft", "open")["data"]
    draft = run(
        client,
        "draft",
        "patch",
        opened["draft_id"],
        "--expected-draft-revision",
        "1",
        "--base-revision",
        opened["base_revision"],
        "--body",
        json.dumps({"bundle": synthesize(opened["bundle"])}),
    )["data"]
    result = run(client, "eval", "run", "--profile", profile, "--draft-id", draft["draft_id"])
    evidence = result["data"]["evaluation"]
    assert evidence["verdict"] == profile
    p = run(
        client,
        "release",
        "preview",
        "--draft-id",
        draft["draft_id"],
        "--eval-run-id",
        evidence["eval_run_id"],
    )["data"]
    publish = [
        "release",
        "publish",
        "--preview-id",
        p["preview_id"],
        "--reason",
        "Manual review",
        "--actor",
        "reviewer",
    ]
    assert run(client, *publish)["error"]["code"] == "UNVERIFIED_RELEASE_BLOCKED"
    assert target.read_bytes() == b"previous"
    published = run(client, *publish, "--ack-unverified")["data"]
    assert published["approval"]["unverified_acknowledged_by"] == "reviewer"
    assert run(client, *publish, "--ack-unverified")["data"] == published
    material = target.read_bytes()
    rollback = [
        "release",
        "rollback",
        "--actor",
        "reviewer",
        "--release-id",
        published["release_id"],
    ]
    assert (
        run(
            client,
            *rollback,
            "--kind",
            "internal_rollback",
            "--base-revision",
            published["revision_id"],
        )["data"]["accepted_revision"]
        == opened["base_revision"]
    )
    assert target.read_bytes() == material
    external = [
        *rollback,
        "--kind",
        "external_revert",
        "--target-uri",
        TARGET,
        "--expected-target-digest",
        published["revision_id"],
    ]
    target.write_bytes(b"external editor")
    assert run(client, *external)["error"]["code"] == "WRITEBACK_CONFLICT_HELD"
    assert target.read_bytes() == b"external editor"
    target.write_bytes(material)
    assert run(client, *external)["ok"]
    assert target.read_bytes() == b"previous"


@pytest.mark.parametrize("offset_us", [-1, 0, 1], ids=["before", "boundary", "after"])
def test_preview_expiry_and_first_publication_revert(
    client: TestClient, tmp_path: Path, studio_clock: StudioClock, offset_us: int
) -> None:
    opened = run(client, "draft", "open")["data"]
    patch = PromptOntologyAdapter().compute_diff(opened["bundle"], synthesize(opened["bundle"]))
    updated = run(
        client,
        "draft",
        "patch",
        opened["draft_id"],
        "--body",
        json.dumps(
            {
                "patch": patch.model_dump(),
                "base_revision": opened["base_revision"],
                "expected_draft_revision": 1,
            }
        ),
    )["data"]
    result = run(client, "eval", "run", "--draft-id", updated["draft_id"])
    evaluation = result["data"]["evaluation"]
    preview = [
        "release",
        "preview",
        "--draft-id",
        updated["draft_id"],
        "--eval-run-id",
        evaluation["eval_run_id"],
    ]
    pinned = run(client, *preview, "--ttl-seconds", "1")["data"]
    assert datetime.fromisoformat(pinned["expires_at"]) == studio_clock.now + timedelta(seconds=1)
    studio_clock.now += timedelta(seconds=1, microseconds=offset_us)
    publish = [
        "release",
        "publish",
        "--actor",
        "reviewer",
        "--reason",
        "Verified cases",
        "--preview-id",
    ]
    result = run(client, *publish, pinned["preview_id"])
    if offset_us >= 0:
        assert result["error"]["code"] == "PREVIEW_EXPIRED"
        assert not (tmp_path / TARGET).exists()
        return
    release = result["data"]
    assert datetime.fromisoformat(release["approval"]["approved_at"]) == studio_clock.now
    assert (tmp_path / TARGET).exists()
    assert run(
        client,
        "release",
        "rollback",
        "--actor",
        "reviewer",
        "--kind",
        "external_revert",
        "--release-id",
        release["release_id"],
        "--target-uri",
        TARGET,
        "--expected-target-digest",
        updated["content_sha256"],
    )["ok"]
    assert not (tmp_path / TARGET).exists()


@pytest.mark.parametrize(
    "args,code", [(["skill"], 0), (["draft"], 2), (["scope", "--url", "invalid"], 2)]
)
def test_installed_cli_exit_status(args: list[str], code: int) -> None:
    installed_cli(*args, exit_code=code)


@pytest.mark.parametrize(
    "args,exit_code,code,retryable",
    [
        (["unknown"], 2, "USAGE", False),
        (["scope", "--url", "http://127.0.0.1:1"], 1, "UNAVAILABLE", True),
    ],
)
def test_installed_cli_structured_failure(
    args: list[str], exit_code: int, code: str, retryable: bool
) -> None:
    result = installed_cli(*args, exit_code=exit_code)
    assert result["ok"] is False
    assert result["error"]["code"] == result["diagnostics"][0]["code"] == code
    assert result["error"]["retryable"] is retryable


def test_default_strict_policy_blocks_ack(tmp_path: Path) -> None:
    with TestClient(create_app(workspace=tmp_path)) as c:
        d = run(c, "draft", "open")["data"]
        e = run(c, "eval", "run", "--draft-id", d["draft_id"], "--profile", "not_evaluated")[
            "data"
        ]["evaluation"]
        p = run(
            c, "release", "preview", "--draft-id", d["draft_id"], "--eval-run-id", e["eval_run_id"]
        )["data"]
        denied = run(
            c,
            "release",
            "publish",
            "--actor",
            "reviewer",
            "--ack-unverified",
            "--reason",
            "Checked",
            "--preview-id",
            p["preview_id"],
        )
        assert denied["error"]["code"] == "UNVERIFIED_RELEASE_BLOCKED"
        assert not (tmp_path / TARGET).exists()


def test_scoped_mcp_and_http_share_handler(client: TestClient) -> None:
    draft = run(client, "draft", "open")["data"]
    binding = CommandContext(
        command_id="c",
        trace_id="t",
        scope_id=SCOPE,
        actor="agent",
        capabilities=["draft.patch", "release.publish"],
        draft_id=draft["draft_id"],
        idempotency_key=None,
        base_revision=draft["base_revision"],
    )
    mcp = ScopedMCP(client.app.state.command_handler, binding)
    body = {
        "draft_id": draft["draft_id"],
        "base_revision": draft["base_revision"],
        "expected_draft_revision": 1,
        "bundle": synthesize(draft["bundle"]),
    }
    updated = client.portal.call(mcp.call_tool, "draft.patch", body, "shared")
    assert updated == run(client, "draft", "show", draft["draft_id"])["data"]
    assert (
        updated
        == run(
            client,
            "draft",
            "patch",
            draft["draft_id"],
            "--body",
            json.dumps(body),
            "--idempotency-key",
            "shared",
        )["data"]
    )
    with pytest.raises(HumanApprovalRequiredError):
        client.portal.call(mcp.call_tool, "release.publish", {}, None)
    with pytest.raises(CapabilityUnauthorizedError):
        client.portal.call(mcp.call_tool, "draft.patch", {**body, "draft_id": "other"}, None)


@pytest.mark.parametrize("offset_us", [-1, 0, 1], ids=["before", "boundary", "after"])
def test_preview_lease_expiry(studio_clock: StudioClock, offset_us: int) -> None:
    runtime = PreviewRuntime(clock=studio_clock)
    runtime.create_task(
        CreateTaskRequest(
            scope_id=SCOPE, task_type="demo", payload={}, created_by="actor", trace_id="trace"
        )
    )
    run = runtime.claim_next_run("owner", 1)
    assert run and run.lease_expires_at == studio_clock.now + timedelta(seconds=1)
    studio_clock.now += timedelta(seconds=1, microseconds=offset_us)
    assert runtime.renew_lease(run.run_id, "owner", run.fence, 1) == (offset_us < 0)
    assert runtime.recover_expired_leases(studio_clock()) == ([] if offset_us < 0 else [run])


@pytest.mark.asyncio
async def test_sse_reads_after_lost_wakeup() -> None:
    runtime = PreviewRuntime()
    task = runtime.create_task(
        CreateTaskRequest(
            scope_id=SCOPE, task_type="demo", payload={}, created_by="actor", trace_id="trace"
        )
    )
    run_record = runtime.claim_next_run("owner", 60)
    assert run_record is not None
    frames = event_frames(runtime, SilentNotifier(), task.task_id, 2, 0.005)
    heartbeat = await asyncio.wait_for(anext(frames), 1)
    assert heartbeat.startswith("event: heartbeat\n") and "id:" not in heartbeat
    runtime.append_event_and_transition(
        TransitionCommand(
            task_id=task.task_id,
            run_id=run_record.run_id,
            lease_owner="owner",
            fence=1,
            correlation_id="trace",
            type="terminal",
            status="succeeded",
            payload={},
        )
    )
    assert (await anext(frames)).startswith("id: 3\nevent: terminal\n")
    with pytest.raises(StopAsyncIteration):
        await anext(frames)


def test_cli_failures_and_contract() -> None:
    def drop(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("", request=request)

    with httpx.Client(transport=httpx.MockTransport(drop)) as c:
        assert run(c, "unknown")["exitCode"] == 2
        assert run(c, "scope")["exitCode"] == 1
        assert run(c, "scope", "--url", "ftp://host")["exitCode"] == 2
        assert run(c, "scope", "--url", "http://localhost:bad-port")["exitCode"] == 2
        assert run(c, "scope", "--body", "{")["exitCode"] == 2
    skill = (
        files("ancrel_rsi_studio_template").joinpath("skills/prompt-studio/SKILL.md").read_bytes()
    )
    assert skill == (ROOT / "examples/be.rsi-studio-template/SKILL.md").read_bytes()
    assert cli.execute(["skill"])["data"]["markdown"].encode() == skill
    source = Path(cli.__file__).read_text()
    imports = [
        node.module for node in ast.walk(ast.parse(source)) if isinstance(node, ast.ImportFrom)
    ]
    imports += [
        alias.name
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.Import)
        for alias in node.names
    ]
    assert not any(
        name
        and name.startswith(
            (
                "sqlite3",
                "ancrel_task_runtime",
                "ancrel_rsi_kernel",
                "ancrel_rsi_studio_template",
                "sqlalchemy",
            )
        )
        for name in imports
    )
    assert "sqlite3" not in source
    assert not any(isinstance(n, ast.ImportFrom) and n.level for n in ast.walk(ast.parse(source)))


def test_jsonrpc_scoped_tool_discovery_and_call(client: TestClient) -> None:
    binding = CommandContext(
        command_id="cmd",
        trace_id="trace",
        scope_id=SCOPE,
        actor="agent",
        capabilities=["prompt.inspect_rubric", "release.publish"],
        idempotency_key=None,
        base_revision=None,
    )
    mcp = ScopedMCP(client.app.state.command_handler, binding)

    def request(method: str, params: dict[str, Any]) -> dict[str, Any]:
        return client.portal.call(
            mcp.dispatch, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
        )

    assert [t["name"] for t in request("tools/list", {})["result"]["tools"]] == [
        "prompt.inspect_rubric"
    ]
    bundle = run(client, "draft", "open")["data"]["bundle"]
    params = {"name": "prompt.inspect_rubric", "arguments": {"bundle": bundle}}
    assert request("tools/call", params)["result"]["structuredContent"] == {
        "rubric": bundle["rubric.yaml"]
    }
    assert request("tools/call", {"name": "release.publish"})["result"]["isError"]


def test_follow_reports_interrupted_stream() -> None:
    def fetch(req: httpx.Request) -> httpx.Response:
        if req.headers.get("accept") == "text/event-stream":
            return httpx.Response(200, text="event: heartbeat\\ndata: {}\\n\\n")
        return httpx.Response(200, json={"status": "running", "last_event_seq": 2})

    with httpx.Client(transport=httpx.MockTransport(fetch)) as c:
        result = run(c, "task", "events", "task", "--follow")
        assert result["exitCode"] == 1


def test_catalog_and_export_schema() -> None:
    descriptor = json.loads((ROOT / "catalog/items/be.rsi-studio-template.json").read_bytes())
    artifact = json.loads(
        (ROOT / "packages/backend/python/rsi-studio-template/ancrel.export.json").read_bytes()
    )
    assert artifact == manifest()
    for name, record in [("catalog-descriptor", descriptor), ("backend-export", artifact)]:
        schema_validator(name + ".v1.json").validate(record)
