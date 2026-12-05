"""HTTP client for the Solver Starter control plane."""

import argparse
import json
import os
import sys
from collections.abc import Sequence
from importlib.resources import files
from typing import Any, NoReturn
from urllib.parse import quote
from uuid import uuid4

import httpx

from .routes import ROUTES


class Parser(argparse.ArgumentParser):
    def error(self, message: str) -> NoReturn:
        raise ValueError(message)


def envelope(command: str, data: object = None) -> dict[str, Any]:
    return {
        "schemaVersion": "ancrel.cli.v1",
        "command": command,
        "ok": True,
        "data": data,
        "diagnostics": [],
        "exitCode": 0,
    }


def fail(command: str, code: str, message: str, details: object = None) -> dict[str, Any]:
    result = envelope(command)
    status = 2 if code in ("USAGE", "VERSION_MISMATCH", "VALIDATION_ERROR") else 1
    result.update(
        ok=False,
        exitCode=status,
        error={
            "code": code,
            "message": message or code,
            "retryable": code in ("UNAVAILABLE", "SANDBOX_CAPABILITY_UNAVAILABLE"),
            "details": details or {},
        },
        diagnostics=[{"severity": "error", "code": code, "message": message or code}],
    )
    return result


def execute(argv: Sequence[str], client: httpx.Client | None = None) -> dict[str, Any]:
    command = "usage"
    parser = Parser(
        prog="ancrel-solver-starter", description="Evaluate solver drafts and inspect experiments."
    )
    parser.add_argument("words", nargs="+")
    parser.add_argument("--url", default=os.getenv("SOLVER_URL", "http://127.0.0.1:8770"))
    parser.add_argument("--actor", default="agent")
    parser.add_argument("--port", type=int, default=8770)
    parser.add_argument("--body", default="{}")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--no-wait", action="store_true")
    parser.add_argument("--if-match")
    parser.add_argument("--idempotency-key")
    fields = {
        "seed": int,
        "iterations": int,
        "max-generations": int,
        "max-evaluations": int,
        "max-cost-usd": float,
        "max-cpu-seconds": float,
        "max-wall-clock-seconds": float,
        "max-llm-tokens": int,
        "candidate-id": str,
        "draft-id": str,
        "preview-id": str,
        "release-id": str,
        "experiment-id": str,
        "reason": str,
        "view": str,
        "archive": str,
        "strategy": str,
        "tier": str,
        "eval-run-id": str,
        "base-revision": str,
        "expected-draft-revision": int,
        "search-family": str,
    }
    for key, kind in fields.items():
        parser.add_argument("--" + key, type=kind)
    try:
        if "-h" in argv or "--help" in argv:
            return envelope("help", {"usage": parser.format_help(), "commands": list(ROUTES)})
        args = parser.parse_intermixed_args(argv)
        words = list(args.words)
        command = words.pop(0)
        if command == "serve" and not words:
            import uvicorn

            if not 1 <= args.port <= 65535:
                raise ValueError("Invalid port")
            uvicorn.run(
                "ancrel_rsi_solver_starter.app:create_app",
                factory=True,
                host="127.0.0.1",
                port=args.port,
            )
            return envelope(command)
        if command == "skill" and not words:
            skill = files("ancrel_rsi_solver_starter").joinpath("skills/solver-starter/SKILL.md")
            return envelope(command, {"markdown": skill.read_text()})
        if command not in ("scope", "health") and words:
            command += "." + words.pop(0)
        routes = {
            **ROUTES,
            "health": ("GET", "health"),
            "task.events": ("GET", "tasks/{task_id}/events"),
        }
        if command not in routes:
            raise ValueError("Unknown command")
        method, path = routes[command]
        if "{" in path:
            if not words:
                raise ValueError("Supply the resource identifier")
            path = (
                path[: path.index("{")] + quote(words.pop(0), safe="") + path[path.index("}") + 1 :]
            )
        if words:
            raise ValueError("Unexpected arguments")
        body = json.loads(args.body)
        if not isinstance(body, dict):
            raise ValueError("--body expects a JSON object")
        for key in fields:
            name = key.replace("-", "_")
            value = getattr(args, name)
            if value is not None:
                if name == "archive":
                    value = value.replace("-", "_")
                body["max_sandbox_cpu_seconds" if name == "max_cpu_seconds" else name] = value
        if args.no_wait:
            if command != "experiment.run":
                raise ValueError("--no-wait requires experiment run")
            body["wait"] = False
        location = httpx.URL(args.url)
        if (
            location.scheme not in ("http", "https")
            or not location.host
            or location.query
            or location.fragment
        ):
            raise ValueError("Expected an HTTP host URL")
        headers = {"X-Actor": args.actor, "traceparent": f"00-{uuid4().hex}-{uuid4().hex[:16]}-01"}
        for name, val in (("If-Match", args.if_match), ("Idempotency-Key", args.idempotency_key)):
            if val:
                headers[name] = val
        if args.actor == "reviewer" and (token := os.getenv("SOLVER_REVIEWER_TOKEN")):
            headers["Authorization"] = "Bearer " + token
        owned = client is None
        client = client or httpx.Client(timeout=httpx.Timeout(10, read=None))
        try:
            response = client.request(
                method,
                args.url.rstrip("/") + "/api/v1/" + path,
                headers=headers,
                params=body if method == "GET" else None,
                json=body if method != "GET" else None,
            )
        finally:
            if owned:
                client.close()
        if response.is_error:
            try:
                err = response.json()
            except ValueError:
                err = {}
            if not isinstance(err, dict):
                err = {}
            code = err.get(
                "code", "UNAVAILABLE" if response.status_code >= 500 else "VALIDATION_ERROR"
            )
            if code == "NOT_FOUND":
                code = "TASK_NOT_FOUND"
            return fail(
                command, code, err.get("message") or response.reason_phrase, err.get("details")
            )
        return envelope(command, response.json())
    except (ValueError, httpx.InvalidURL) as exc:
        return fail(command, "USAGE", str(exc))
    except (httpx.HTTPError, OSError) as exc:
        return fail(command, "UNAVAILABLE", str(exc))


def main() -> int:
    result = execute(sys.argv[1:])
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    return int(result["exitCode"])
