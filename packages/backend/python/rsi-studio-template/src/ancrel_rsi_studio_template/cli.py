"""HTTP command client. The serve subcommand launches the separately composed ASGI app."""

import argparse
import json
import os
import sys
from collections.abc import Sequence
from importlib.resources import files
from typing import Any, NoReturn
from urllib.parse import quote, urlsplit
from uuid import uuid4

import httpx


class Usage(ValueError):
    pass


class Parser(argparse.ArgumentParser):
    def error(self, message: str) -> NoReturn:
        raise Usage(message)


def envelope(command: str, data: object = None) -> dict[str, Any]:
    return {
        "schemaVersion": "ancrel.cli.v1",
        "command": command,
        "ok": True,
        "data": data,
        "diagnostics": [],
        "exitCode": 0,
    }


def failure(
    command: str,
    code: str,
    message: str,
    *,
    details: object = None,
    action: str = "fix_input",
) -> dict[str, Any]:
    result = envelope(command)
    message = message or code
    exit_code = 2 if code in ("USAGE", "VALIDATION_ERROR", "VERSION_MISMATCH") else 1
    result.update(ok=False, exitCode=exit_code, next={"action": action})
    result["error"] = {
        "code": code,
        "message": message,
        "retryable": code
        in (
            "WAITING_INPUT",
            "DELIVERY_UNKNOWN",
            "UNAVAILABLE",
            "SANDBOX_CAPABILITY_UNAVAILABLE",
        ),
        "details": details if isinstance(details, dict) else {},
    }
    if code != "WAITING_INPUT":
        result["diagnostics"] = [{"code": code, "severity": "error", "message": message}]
    return result


COMMANDS = {
    "scope": ("GET", "scopes"),
    "draft.open": ("POST", "drafts"),
    "draft.show": ("GET", "drafts/{id}"),
    "draft.patch": ("PATCH", "drafts/{id}"),
    "draft.diff": ("GET", "drafts/{id}/diff"),
    "eval.run": ("POST", "evals"),
    "experiment.run": ("POST", "experiments"),
    "experiment.compare": ("POST", "experiments/compare"),
    "experiment.status": ("GET", "experiments/{id}"),
    "experiment.archive": ("GET", "experiments/{id}/archive"),
    "intervention.respond": ("POST", "interventions/{id}/respond"),
    "release.preview": ("POST", "releases/preview"),
    "release.publish": ("POST", "releases/publish"),
    "release.status": ("GET", "releases/{id}/journal"),
    "release.rollback": ("POST", "releases/rollback"),
    "task.events": ("GET", "tasks/{id}/events"),
    **{
        "prompt." + name: ("POST", "verbs/prompt." + name)
        for name in ("inspect_rubric", "lint_variables", "synthesize_candidate")
    },
}
DOMAIN_ERRORS = {
    "TASK_FAILED",
    "CONFLICT",
    "IDEMPOTENCY_MISMATCH",
    "REVISION_CONFLICT",
    "PREVIEW_EXPIRED",
    "UNAUTHORIZED",
    "HUMAN_APPROVAL_REQUIRED",
    "STALE_FENCE",
    "ACTIVE_RUN_CONFLICT",
    "INTERVENTION_EXPIRED",
    "INVALID_STATE_TRANSITION",
    "TASK_NOT_FOUND",
    "EXTERNAL_DRAFT_MODIFIED",
    "WRITEBACK_CONFLICT_HELD",
    "UNVERIFIED_RELEASE_BLOCKED",
    "CAPABILITY_UNAUTHORIZED",
    "DELIVERY_UNKNOWN",
    "KERNEL_ERROR",
    "SANDBOX_CAPABILITY_UNAVAILABLE",
    "BUDGET_EXHAUSTED",
    "HOLDOUT_QUERY_LIMIT_EXCEEDED",
    "IMMUTABLE_PATH_VIOLATION",
    "INVARIANT_VETOED",
}

SEARCH_FLAGS = {
    "strategy": str,
    "arms": str,
    "seed": int,
    "max_generations": int,
    "max_evaluations": int,
    "max_llm_tokens": int,
    "max_cost_usd": float,
    "max_wall_clock_seconds": float,
    "max_sandbox_cpu_seconds": float,
}


def parser() -> Parser:
    p = Parser(
        prog="ancrel-prompt-studio",
        description="Review prompt drafts, run experiments and manage releases over HTTP.",
    )
    p.add_argument("words", nargs="+", metavar="COMMAND")
    p.add_argument("--url", default=os.getenv("PROMPT_STUDIO_URL", "http://127.0.0.1:8765"))
    p.add_argument("--actor", default=os.getenv("PROMPT_STUDIO_ACTOR", "agent"))
    p.add_argument("--idempotency-key")
    p.add_argument("--if-match")
    p.add_argument("--body", default="{}", help="Command payload as a JSON object")
    p.add_argument("--json", action="store_true", help="JSON is the default output format")
    p.add_argument("--no-wait", action="store_true", help="Return after enqueueing work")
    p.add_argument("--follow", action="store_true")
    p.add_argument("--after-seq", type=int, default=0)
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--factory", default="ancrel_rsi_studio_template.app:create_app")
    for name, kind in SEARCH_FLAGS.items():
        p.add_argument("--" + name.replace("_", "-"), type=kind)
    for name in (
        "draft-id",
        "base-revision",
        "target-revision",
        "eval-run-id",
        "preview-id",
        "release-id",
        "response",
        "reason",
        "profile",
        "kind",
        "target-uri",
        "expected-target-digest",
    ):
        p.add_argument("--" + name)
    for name in ("ttl-seconds", "expected-draft-revision"):
        p.add_argument("--" + name, type=int)
    for name in ("ack-unverified", "ask"):
        p.add_argument("--" + name, action="store_true", default=None)
    return p


def from_response(command: str, response: httpx.Response) -> dict[str, Any]:
    if response.is_error:
        try:
            body = response.json()
        except ValueError:
            body = {}
        if not isinstance(body, dict):
            body = {}
        code = body.get("code")
        if response.status_code >= 500:
            return failure(
                command,
                code if code in DOMAIN_ERRORS else "UNAVAILABLE",
                body.get("message") or "Host unavailable",
                details=body.get("details"),
                action="retry_after",
            )
        if code not in DOMAIN_ERRORS and code not in ("VERSION_MISMATCH", "VALIDATION_ERROR"):
            code = {
                409: "CONFLICT",
                401: "UNAUTHORIZED",
                403: "CAPABILITY_UNAUTHORIZED",
                404: "TASK_NOT_FOUND",
            }.get(response.status_code, "VALIDATION_ERROR")
        config_error = code in ("VERSION_MISMATCH", "VALIDATION_ERROR")
        action = (
            "fix_input"
            if config_error
            else "request_human_approval"
            if response.status_code == 403
            else "refresh_and_recreate"
        )
        return failure(
            command,
            code,
            body.get("message") or "Host rejected the request",
            details=body.get("details"),
            action=action,
        )
    data = response.json()
    if not isinstance(data, dict):
        raise ValueError("Expected an object from the host")
    receipt = data.get("receipt")
    if isinstance(receipt, dict) and receipt.get("state") == "waiting_input":
        result = failure(
            command,
            "WAITING_INPUT",
            data["prompt"],
            details={"deadline_at": data["deadline_at"]},
            action="respond_intervention",
        )
        result["data"] = data
        result["receipt"] = receipt
        result["next"]["command_template"] = (
            f"ancrel-prompt-studio intervention respond {data['intervention_id']} "
            f"--actor reviewer --response continue --target-revision {data['target_revision']}"
        )
        return result
    result = envelope(command, data)
    if receipt:
        result["receipt"] = receipt
    return result


def execute(argv: Sequence[str], client: httpx.Client | None = None) -> dict[str, Any]:
    command = "usage"
    try:
        if "--help" in argv or "-h" in argv:
            return envelope("help", {"usage": parser().format_help()})
        args = parser().parse_intermixed_args(argv)
        words = list(args.words)
        command = words.pop(0)
        if command not in ("scope", "skill", "serve") and words:
            command += "." + words.pop(0)
        if command == "skill" and not words:
            skill = files("ancrel_rsi_studio_template").joinpath("skills/prompt-studio/SKILL.md")
            return envelope(command, {"markdown": skill.read_text(encoding="utf-8")})
        if command == "serve" and not words:
            import uvicorn

            if not 1 <= args.port <= 65535:
                raise ValueError("Invalid listen port")
            try:
                uvicorn.run(
                    args.factory, factory=True, host="127.0.0.1", port=args.port, access_log=False
                )
            except SystemExit as exc:
                if exc.code:
                    return failure(
                        command, "UNAVAILABLE", "Host startup failed", action="retry_after"
                    )
            return envelope(command)
        if command not in COMMANDS:
            raise Usage("Unknown command")
        method, path = COMMANDS[command]
        if "{id}" in path:
            if not words:
                raise Usage("Supply the resource ID")
            path = path.format(id=quote(words.pop(0), safe=""))
        if words or (args.follow and command != "task.events"):
            raise Usage("Unexpected command arguments")
        body = json.loads(args.body)
        if not isinstance(body, dict):
            raise Usage("--body expects a JSON object")
        if args.no_wait:
            if command not in ("eval.run", "experiment.run"):
                raise Usage("--no-wait requires eval run or experiment run")
            body["wait"] = False
        for flag in SEARCH_FLAGS:
            if (value := getattr(args, flag)) is not None:
                if command not in ("experiment.run", "experiment.compare"):
                    raise Usage("Search options require experiment run or compare")
                body[flag] = (
                    ["reflective_evolution" if a == "reflective" else a for a in value.split(",")]
                    if flag == "arms"
                    else value
                )
        for key in (
            "draft_id",
            "base_revision",
            "target_revision",
            "eval_run_id",
            "preview_id",
            "release_id",
            "response",
            "reason",
            "profile",
            "kind",
            "target_uri",
            "expected_target_digest",
            "ttl_seconds",
            "expected_draft_revision",
            "ask",
            "ack_unverified",
        ):
            if (value := getattr(args, key)) is not None:
                body[key] = value
        url = urlsplit(args.url)
        if url.scheme not in ("http", "https") or not url.hostname or url.query or url.fragment:
            raise ValueError("Expected an HTTP host URL")
        location = args.url.rstrip("/") + "/api/v1/" + path
        headers = {"X-Actor": args.actor, "traceparent": f"00-{uuid4().hex}-{uuid4().hex[:16]}-01"}
        if args.idempotency_key:
            headers["Idempotency-Key"] = args.idempotency_key
        if args.if_match:
            headers["If-Match"] = args.if_match
        owned = client is None
        long_search = command in ("experiment.run", "experiment.compare")
        client = client or httpx.Client(timeout=httpx.Timeout(30, read=None if long_search else 30))
        try:
            if args.follow:
                headers["Accept"] = "text/event-stream"
                with client.stream(
                    "GET",
                    location,
                    headers=headers,
                    params={"after_seq": args.after_seq},
                    timeout=None,
                ) as response:
                    if response.is_error:
                        response.read()
                        return from_response(command, response)
                    event = ""
                    last = args.after_seq
                    for line in response.iter_lines():
                        if line.startswith("event: "):
                            event = line[7:]
                        if line.startswith("data: ") and event != "heartbeat":
                            record = json.loads(line[6:])
                            last = record["seq"]
                            print(json.dumps(record, ensure_ascii=False), flush=True)
                            if event == "terminal":
                                return envelope(command, {"last_seq": last})
                headers.pop("Accept")
                head = client.get(location, headers=headers, params={"after_seq": last})
                if head.is_error:
                    return from_response(command, head)
                state = head.json()
                if (
                    state["status"] in ("succeeded", "failed", "cancelled")
                    and last >= state["last_event_seq"]
                ):
                    return envelope(command, {"last_seq": last})
                return failure(
                    command,
                    "UNAVAILABLE",
                    f"Event stream interrupted. Resume with --after-seq {last}.",
                    action="retry_after",
                )
            params = {"after_seq": args.after_seq} if command == "task.events" else None
            response = client.request(
                method,
                location,
                headers=headers,
                params=params,
                json=body if method != "GET" else None,
            )
            return from_response(command, response)
        finally:
            if owned:
                client.close()
    except Usage as exc:
        return failure(command, "USAGE", str(exc))
    except (httpx.HTTPError, OSError) as exc:
        return failure(command, "UNAVAILABLE", str(exc), action="retry_after")
    except (ValueError, KeyError, httpx.InvalidURL) as exc:
        return failure(command, "VALIDATION_ERROR", str(exc))


def main() -> int:
    result = execute(sys.argv[1:])
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    return int(result["exitCode"])
