"""Fault preflight using the installed client, HTTP, real workers and durable kernel state."""

import asyncio
import concurrent.futures
import json
import socket
import sqlite3
import subprocess
import sys
import threading
from collections.abc import Iterator
from contextlib import closing, contextmanager
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryFile
from typing import Any
from unittest.mock import Mock

import httpx
import pytest
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_studio_template import cli
from ancrel_rsi_studio_template.adapters.commit import TARGET, PromptApprovalPolicy
from ancrel_rsi_studio_template.app import ScopedMCP, create_app
from ancrel_rsi_studio_template.preview_kernel import SCOPE
from ancrel_task_runtime.errors import StaleFenceError
from ancrel_task_runtime.ports import RunContextProtocol
from fastapi.testclient import TestClient

from .conftest import ENVELOPE, SilentNotifier, installed_cli, wait_for_health

API = "/api/v1"


def invoke(client: httpx.Client, *words: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    opts = ["--body", json.dumps(body)] if body is not None else []
    result = cli.execute([*words, *opts, "--json", "--url", str(client.base_url)], client)
    ENVELOPE.validate(result)
    return result


def success(
    client: httpx.Client, *words: str, body: dict[str, Any] | None = None
) -> dict[str, Any]:
    result = invoke(client, *words, body=body)
    assert result["exitCode"] == 0, result
    return result["data"]


def patched(client: httpx.Client) -> dict[str, Any]:
    opened = success(client, "draft", "open")
    generated = success(client, "prompt", "synthesize_candidate", body={"bundle": opened["bundle"]})
    return success(
        client,
        "draft",
        "patch",
        opened["draft_id"],
        "--base-revision",
        opened["base_revision"],
        "--expected-draft-revision",
        "1",
        body=generated,
    )


def preview(
    client: httpx.Client, draft: dict[str, Any], profile: str = "verified", ttl: int = 300
) -> dict[str, Any]:
    evaluation = success(
        client, "eval", "run", "--draft-id", draft["draft_id"], "--profile", profile
    )
    evidence = evaluation["evaluation"]
    assert evidence["verdict"] == ("passed" if profile == "verified" else profile)
    return success(
        client,
        "release",
        "preview",
        "--draft-id",
        draft["draft_id"],
        "--eval-run-id",
        evidence["eval_run_id"],
        "--ttl-seconds",
        str(ttl),
    )


def publish_args(p: dict[str, Any]) -> list[str]:
    return [
        "release",
        "publish",
        "--preview-id",
        p["preview_id"],
        "--actor",
        "reviewer",
        "--reason",
        "Reviewed twelve synthetic summaries",
    ]


@contextmanager
def network_host(
    root: Path,
    *,
    crash: bool = False,
    drop_wakeups: bool = False,
    mode: str = "normal",
    prefix: tuple[str, ...] = (),
) -> Iterator[tuple[httpx.Client, subprocess.Popen[bytes]]]:
    with TemporaryFile() as stdout, TemporaryFile() as stderr:
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            port = listener.getsockname()[1]
            proc = subprocess.Popen(
                [
                    *prefix,
                    sys.executable,
                    "-u",
                    str(Path(__file__).with_name("crash_host.py")),
                    str(listener.fileno()),
                    str(root),
                    "crash" if crash else "drop" if drop_wakeups else mode,
                ],
                stdout=stdout,
                stderr=stderr,
                pass_fds=[listener.fileno()],
            )
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=10) as client:
                wait_for_health(client, proc, stdout, stderr)
                yield client, proc
        finally:
            if proc.poll() is None:
                proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=10)
                raise
            finally:
                # Preserve capfd coverage of subprocess output in the redaction tests.
                for stream, dest in ((stdout, sys.stdout), (stderr, sys.stderr)):
                    stream.seek(0)
                    dest.write(stream.read().decode(errors="replace"))


def test_readiness_failure_reports_http_and_child_output() -> None:
    proc = Mock(spec=subprocess.Popen)
    proc.poll.side_effect = [None, 17, 17]
    transport = httpx.MockTransport(lambda request: httpx.Response(503, text="migrating"))
    with (
        httpx.Client(transport=transport, base_url="http://test") as client,
        pytest.raises(pytest.fail.Exception) as failure,
    ):
        wait_for_health(client, proc, BytesIO(b"starting"), BytesIO(b"bad config"))
    message = str(failure.value)
    for detail in ("exit=17", "503 migrating", "stdout: starting", "stderr: bad config"):
        assert detail in message


def test_installed_cli_sandbox_unavailable(tmp_path: Path) -> None:
    with network_host(tmp_path) as (client, _):
        draft = success(client, "draft", "open")
        result = installed_cli(
            "eval",
            "run",
            "--draft-id",
            draft["draft_id"],
            "--body",
            '{"sandbox":{"network_policy":"deny"}}',
            "--url",
            str(client.base_url),
            exit_code=1,
        )
        assert result["ok"] is False
        assert result["error"]["code"] == "SANDBOX_CAPABILITY_UNAVAILABLE"
        assert result["diagnostics"][0]["code"] == result["error"]["code"]
        assert result["error"]["retryable"] is True


def test_denied_publish_audited_once_per_transport(tmp_path: Path) -> None:
    path = tmp_path / "data/kernel.sqlite3"
    code = "HUMAN_APPROVAL_REQUIRED"
    payload = {"preview_id": "placeholder", "reason": "review requested"}

    def count() -> int:
        with closing(sqlite3.connect(path)) as db:
            return db.execute("SELECT COUNT(*) FROM audit").fetchone()[0]

    def check_denial(before: int) -> None:
        assert count() == before + 1
        with closing(sqlite3.connect(path)) as db:
            row = db.execute("SELECT record FROM audit ORDER BY seq DESC LIMIT 1").fetchone()
        record = json.loads(row[0])
        assert (record["actor"], record["verb"], record["status"]) == (
            "agent",
            "release.publish",
            code,
        )

    with network_host(tmp_path) as (client, _):
        before = count()
        response = client.post(
            API + "/releases/publish", headers={"X-Actor": "agent"}, json=payload
        )
        assert response.status_code == 403
        denial = response.json()
        assert denial["code"] == code
        check_denial(before)

        before = count()
        result = installed_cli(
            "release",
            "publish",
            "--actor",
            "agent",
            "--body",
            json.dumps(payload),
            "--url",
            str(client.base_url),
            exit_code=1,
        )
        assert result["error"] == {**denial, "retryable": False}
        check_denial(before)

    app = create_app(workspace=tmp_path)
    with TestClient(app) as embedded:
        binding = CommandContext(
            command_id="call",
            trace_id="trace",
            scope_id=SCOPE,
            actor="agent",
            capabilities=["release.publish", "human"],
            idempotency_key=None,
            base_revision=None,
        )
        mcp = ScopedMCP(app.state.command_handler, binding)
        before = count()
        result = embedded.portal.call(
            mcp.dispatch,
            {
                "jsonrpc": "2.0",
                "method": "tools/call",
                "id": 1,
                "params": {"name": "release.publish", "arguments": payload},
            },
        )["result"]
        assert result["isError"] is True
        assert result["structuredContent"] == denial
        check_denial(before)


def test_out_of_scope_command_denial_is_audited(tmp_path: Path) -> None:
    app = create_app(workspace=tmp_path)
    with TestClient(app) as client:
        rejected = client.get(API + "/scopes", headers={"X-Actor": "agent", "X-Scope": "other"})
        assert rejected.status_code == 403
        assert rejected.json()["code"] == "CAPABILITY_UNAUTHORIZED"
        with closing(sqlite3.connect(tmp_path / "data/kernel.sqlite3")) as db:
            records = [json.loads(row[0]) for row in db.execute("SELECT record FROM audit")]
        assert [(r["scope_id"], r["verb"], r["status"]) for r in records] == [
            ("other", "scope", "CAPABILITY_UNAUTHORIZED")
        ]


def test_live_loop_restart_and_f4_cursor(tmp_path: Path) -> None:
    target = tmp_path / TARGET
    target.parent.mkdir()
    target.write_bytes(b"original workspace bytes")
    with network_host(tmp_path) as (client, _):
        assert success(client, "scope")["scopes"][0]["scope_id"] == SCOPE
        draft = patched(client)
        assert "{{next_step}}" in success(client, "draft", "diff", draft["draft_id"])["diff"]
        args = [
            "eval",
            "run",
            "--draft-id",
            draft["draft_id"],
            "--ask",
            "--idempotency-key",
            "ask-1",
        ]
        waiting = invoke(client, *args)
        assert waiting["exitCode"] == 1 and waiting["error"]["code"] == "WAITING_INPUT"
        task_id = waiting["receipt"]["task_id"]
        events = f"{API}/tasks/{task_id}/events"
        with client.stream("GET", events, headers={"Accept": "text/event-stream"}) as stream:
            stream.raise_for_status()
            prefix = []
            for line in stream.iter_lines():
                if line.startswith("data: "):
                    prefix.append(json.loads(line[6:]))
                if len(prefix) == 2:
                    break
    with network_host(tmp_path, drop_wakeups=True) as (client, _):
        assert invoke(client, *args) == waiting
        assert success(client, "draft", "show", draft["draft_id"]) == draft
        question = waiting["data"]
        with client.stream(
            "GET",
            events + "?after_seq=1",
            headers={"Accept": "text/event-stream", "Last-Event-ID": str(prefix[-1]["seq"])},
        ) as stream:
            records = (
                json.loads(line[6:]) for line in stream.iter_lines() if line.startswith("data: ")
            )
            suffix = [next(records)]
            assert suffix[0]["type"] == "intervention_opened"
            finished = success(
                client,
                "intervention",
                "respond",
                question["intervention_id"],
                "--target-revision",
                question["target_revision"],
                "--response",
                "continue",
                "--actor",
                "reviewer",
            )
            evidence = finished["evaluation"]
            assert evidence["verdict"] == "passed" and evidence["unique_case_count"] == 12
            suffix.extend(records)
        complete = success(client, "task", "events", task_id)["events"]
        assert prefix + suffix == complete
        assert [e["seq"] for e in complete] == list(range(1, len(complete) + 1))
        assert complete[-1]["type"] == "terminal"
        p = success(
            client,
            "release",
            "preview",
            "--draft-id",
            draft["draft_id"],
            "--eval-run-id",
            evidence["eval_run_id"],
        )
        args = [*publish_args(p), "--idempotency-key", "release-1"]
        command = ["ancrel-prompt-studio", *args, "--url", str(client.base_url), "--json"]
        process = subprocess.run(command, capture_output=True, check=True, timeout=10)
        released = json.loads(process.stdout)
        ENVELOPE.validate(released)
        assert released["data"]["approval"]["actor"] == "reviewer"
        material = target.read_bytes()
        assert json.loads(material) == draft["bundle"]
    with network_host(tmp_path) as (client, _):
        assert invoke(client, *args) == released
        release = released["data"]
        assert success(client, "scope")["scopes"][0]["accepted_revision"] == release["revision_id"]
        rollback = [
            "release",
            "rollback",
            "--actor",
            "reviewer",
            "--release-id",
            release["release_id"],
        ]
        restored = success(
            client,
            *rollback,
            "--kind",
            "internal_rollback",
            "--base-revision",
            release["revision_id"],
        )
        assert restored["accepted_revision"] != release["revision_id"]
        assert target.read_bytes() == material
        success(
            client,
            *rollback,
            "--kind",
            "external_revert",
            "--target-uri",
            TARGET,
            "--expected-target-digest",
            p["material_sha256"],
        )
        assert target.read_bytes() == b"original workspace bytes"


def test_f1_f2_f3_real_command_cas_and_expiry(tmp_path: Path) -> None:
    now = datetime(2026, 1, 1, tzinfo=UTC)
    app = create_app(workspace=tmp_path, clock=lambda: now.timestamp())
    with TestClient(app) as client:
        opened = success(client, "draft", "open")
        key, draft = "patch-1", opened["draft_id"]
        base = opened["base_revision"]
        args = [
            "draft",
            "patch",
            draft,
            "--if-match",
            base,
            "--expected-draft-revision",
            "1",
            "--idempotency-key",
            key,
        ]
        candidate = success(
            client, "prompt", "synthesize_candidate", body={"bundle": opened["bundle"]}
        )
        first = invoke(client, *args, body=candidate)
        assert first["ok"] and invoke(client, *args, body=candidate) == first
        mismatch = invoke(client, *args, body={"bundle": opened["bundle"]})
        assert mismatch["exitCode"] == 1 and mismatch["error"]["code"] == "IDEMPOTENCY_MISMATCH"
        path = API + "/drafts/" + draft
        assert client.patch(path, headers={"Idempotency-Key": key}, json={}).status_code == 409
        assert (
            client.patch(path, json={**candidate, "expected_draft_revision": 2}).status_code == 422
        )
        patch = {
            **candidate,
            "draft_id": draft,
            "base_revision": base,
            "expected_draft_revision": 2,
        }
        binding = CommandContext(
            scope_id=SCOPE,
            actor="agent",
            trace_id="trace",
            command_id="cmd",
            draft_id=draft,
            capabilities=["draft.patch"],
            base_revision=base,
            idempotency_key=None,
        )
        mcp = ScopedMCP(app.state.command_handler, binding)
        barrier = threading.Barrier(2)

        def concurrent_patch(transport: str) -> int:
            barrier.wait(timeout=5)
            if transport == "HTTP":
                return client.patch(path, json=patch).status_code
            from ancrel_rsi_kernel.errors import RevisionConflictError

            try:
                client.portal.call(mcp.call_tool, "draft.patch", patch)
            except RevisionConflictError:
                return 409
            return 200

        with concurrent.futures.ThreadPoolExecutor() as pool:
            assert sorted(pool.map(concurrent_patch, ["HTTP", "MCP"])) == [200, 409]
        assert success(client, "draft", "show", draft)["draft_revision"] == 3
        p = preview(client, first["data"], ttl=1)
        assert datetime.fromisoformat(p["expires_at"]) == now + timedelta(seconds=1)
        now += timedelta(seconds=1)
        expired = invoke(client, *publish_args(p))
        assert expired["exitCode"] == 1 and expired["error"]["code"] == "PREVIEW_EXPIRED"
        now += timedelta(microseconds=1)
        assert (
            client.post(
                API + "/releases/publish",
                headers={"X-Actor": "reviewer"},
                json={"preview_id": p["preview_id"], "reason": "Reviewed"},
            ).status_code
            == 409
        )
        assert not (tmp_path / TARGET).exists()
        fresh = preview(client, first["data"], ttl=1)
        now += timedelta(microseconds=999999)
        receipt = success(client, *publish_args(fresh))
        assert datetime.fromisoformat(receipt["approval"]["approved_at"]) == now


@pytest.mark.parametrize("tamper", [False, True])
def test_f6_actual_process_death_and_startup_reconciliation(tmp_path: Path, tamper: bool) -> None:
    target = tmp_path / TARGET
    with network_host(tmp_path, crash=True) as (client, proc):
        draft = patched(client)
        p = preview(client, draft)
        args = [*publish_args(p), "--idempotency-key", "crashed"]
        result = invoke(client, *args)
        assert result["exitCode"] == 1 and proc.wait(timeout=5) == 71
        assert json.loads(target.read_bytes()) == draft["bundle"]
    if tamper:
        target.write_bytes(b"third party revision")
    with network_host(tmp_path) as (client, _):
        journal = success(client, "release", "status", p["preview_id"])
        assert journal["state"] == ("CONFLICT_HELD" if tamper else "RECONCILED")
        replay = invoke(client, *args)
        head = success(client, "scope")["scopes"][0]["accepted_revision"]
        if tamper:
            assert (
                replay["error"]["code"] == "WRITEBACK_CONFLICT_HELD"
                and head == draft["base_revision"]
            )
            assert target.read_bytes() == b"third party revision"
        else:
            assert replay["ok"] and replay["data"]["revision_id"] == head
            assert invoke(client, *args) == replay


@pytest.mark.parametrize("profile", ["not_evaluated", "untrusted"])
def test_f7_review_policy_persists_actual_evidence(tmp_path: Path, profile: str) -> None:
    with TestClient(create_app(workspace=tmp_path)) as client:
        p = preview(client, patched(client), profile=profile)
        args = publish_args(p)
        for extra in ([], ["--ack-unverified"]):
            assert invoke(client, *args, *extra)["error"]["code"] == "UNVERIFIED_RELEASE_BLOCKED"
    with TestClient(
        create_app(workspace=tmp_path, policy=PromptApprovalPolicy("allow_unverified_with_ack"))
    ) as client:
        assert invoke(client, *args)["error"]["code"] == "UNVERIFIED_RELEASE_BLOCKED"
        release = success(client, *args, "--ack-unverified")
        assert release["approval"]["unverified_acknowledged_by"] == "reviewer"
        assert release["approval"]["policy_version"].endswith("allow_unverified_with_ack")
        assert success(client, "release", "status", p["preview_id"])["state"] == "COMMITTED"


def test_f5_stalled_worker_fenced_after_reclaim(tmp_path: Path) -> None:
    now = datetime.now(UTC)
    started, unfreeze, denied = threading.Event(), threading.Event(), threading.Event()

    async def stall(ctx: RunContextProtocol) -> None:
        started.set()
        assert await asyncio.to_thread(unfreeze.wait, 45)
        try:
            ctx.emit("progress", {"stale": True})
        except StaleFenceError:
            denied.set()
            raise

    with TestClient(
        create_app(workspace=tmp_path, clock=lambda: now, before_execute=stall, lease_seconds=2)
    ) as a:
        draft = patched(a)
        queued = success(a, "eval", "run", "--draft-id", draft["draft_id"], "--no-wait")
        task_id = queued["receipt"]["task_id"]
        try:
            assert started.wait(15)
            now += timedelta(seconds=3)
            with TestClient(create_app(workspace=tmp_path, clock=lambda: now)) as b:
                with b.stream(
                    "GET", f"{API}/tasks/{task_id}/events", headers={"Accept": "text/event-stream"}
                ) as stream:
                    events = [
                        json.loads(line[6:])
                        for line in stream.iter_lines()
                        if line.startswith("data: ")
                    ]
                assert [
                    e["payload"]["fence"] for e in events if e["payload"].get("status") == "running"
                ] == [1, 2]
                assert [e["seq"] for e in events] == list(range(1, len(events) + 1))
                assert (
                    events[-1]["type"] == "terminal"
                    and events[-1]["payload"]["verdict"] == "passed"
                )
        finally:
            unfreeze.set()
        assert denied.wait(15)
        assert all(
            "stale" not in e["payload"] for e in success(a, "task", "events", task_id)["events"]
        )


def test_f8_sandbox_external_edit_and_stream_redaction(tmp_path: Path) -> None:
    sentinel = "synthsecretmarker"
    app = create_app(
        workspace=tmp_path, secrets=(sentinel,), notifier=SilentNotifier(), poll_seconds=0.01
    )
    with TestClient(app) as client:
        draft = patched(client)
        body = {"draft_id": draft["draft_id"], "sandbox": {"network_policy": "deny"}}
        rejected = client.post(API + "/evals", json=body)
        assert (
            rejected.status_code == 503
            and rejected.json()["code"] == "SANDBOX_CAPABILITY_UNAVAILABLE"
        )
        assert invoke(client, "eval", "run", body=body)["exitCode"] == 1
        bundle = {**draft["bundle"], "system.md": f"{{{{{sentinel}}}}}"}
        args = [
            "draft",
            "patch",
            draft["draft_id"],
            "--base-revision",
            draft["base_revision"],
            "--expected-draft-revision",
            "2",
        ]
        invalid = invoke(client, *args, body={"bundle": bundle})
        assert invalid["exitCode"] == 2 and sentinel not in json.dumps(invalid)
        bundle["system.md"] = "Summary " + sentinel
        updated = success(client, *args, body={"bundle": bundle})
        assert sentinel not in json.dumps(updated)
        result = success(client, "eval", "run", "--draft-id", draft["draft_id"])
        task_id = result["receipt"]["task_id"]
        stream = client.get(
            f"{API}/tasks/{task_id}/events", headers={"Accept": "text/event-stream"}
        )
        assert sentinel not in stream.text and "[REDACTED]" in stream.text
        managed = tmp_path / "data" / "drafts" / draft["draft_id"] / "material"
        managed.write_bytes(b"external edit")
        edit = invoke(
            client,
            "draft",
            "patch",
            draft["draft_id"],
            "--base-revision",
            draft["base_revision"],
            "--expected-draft-revision",
            "3",
            body={"bundle": draft["bundle"]},
        )
        assert (
            edit["error"]["code"] == "EXTERNAL_DRAFT_MODIFIED"
            and managed.read_bytes() == b"external edit"
        )
        with app.state.studio.db.transaction() as db:
            assert sentinel not in str(
                [row["record"] for row in db.execute("SELECT record FROM audit")]
            )
