from pathlib import Path

import httpx
import pytest
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.provider_registry import OFFLINE
from fastapi.testclient import TestClient

API = "/api/v1/providers"
KEY = "synthetic-marker-9f2a"


def test_public_projection_and_transient_edits(tmp_path: Path) -> None:
    with TestClient(create_app(workspace=tmp_path)) as client:
        offline, gateway = client.get(API).json()
        assert offline["bindingId"] == "offline"
        assert client.post(API + "/offline/models").json()["models"][0]["id"] == OFFLINE
        assert client.post(API + "/offline/probe").json()["auth"] == "not-required"
        assert client.get(API, headers={"X-Scope": "invalid"}).status_code == 403
        body = {"config": gateway, "action": "replace", "key": KEY}
        result = client.put(API + "/gateway", json=body)
        assert result.status_code == 200, result.text
        assert result.json()["secretHint"] == "...9f2a"
        for route in ["/probe", "/models"]:
            transient = client.post(API + route, json={**body, "key": "transient-secret"})
            assert transient.headers["cache-control"] == "no-store"
            assert transient.json()["error"]["code"] == "malformed_url"
            assert "transient-secret" not in transient.text
        assert client.get(API).json()[1] == result.json()
        assert KEY not in client.get(API).text
        for patch in [
            {"baseUrl": "https://127.0.0.1/v1"},
            {"apiKey": KEY},
            {"label": None},
            {"baseUrl": "https://elsewhere.example/v1"},
            {"mode": "browser-direct"},
        ]:
            response = client.put(API + "/gateway", json={**body, "config": {**gateway, **patch}})
            assert response.status_code in (403, 422)
            assert KEY not in response.text
        clear = client.put(API + "/gateway", json={"config": result.json(), "action": "clear"})
        assert clear.json() == gateway
        short = client.put(API + "/gateway", json={**body, "key": "abc"})
        assert short.json()["secretHint"] == "...xxxx"


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (401, "auth"),
        (403, "auth"),
        (404, "not_found"),
        (429, "rate_limit"),
        (200, "protocol"),
        (302, "protocol"),
    ],
)
def test_diagnostics(
    status: int, code: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def upstream(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer " + KEY
        return httpx.Response(status, html="<html>" + KEY + "</html>")

    monkeypatch.setenv("PROMPT_STUDIO_GATEWAY_URL", "https://approved.example/v1")
    monkeypatch.setattr(
        "ancrel_rsi_studio_template.provider_registry.PinnedGateway",
        lambda *_: httpx.MockTransport(upstream),
    )
    with TestClient(create_app(workspace=tmp_path)) as client:
        gateway = client.get(API).json()[1]
        result = client.post(
            API + "/probe", json={"config": gateway, "action": "replace", "key": KEY}
        )
        assert result.json()["error"]["code"] == code
        assert KEY not in result.text
        assert client.get(API).json()[1] == gateway


def test_public_catalog(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PROMPT_STUDIO_GATEWAY_URL", "https://approved.example/v1")
    monkeypatch.setattr(
        "ancrel_rsi_studio_template.provider_registry.PinnedGateway",
        lambda *_: httpx.MockTransport(
            lambda _: httpx.Response(200, json={"data": [{"id": "a"}, {"id": "a"}]})
        ),
    )
    with TestClient(create_app(workspace=tmp_path)) as client:
        gateway = client.get(API).json()[1]
        result = client.post(API + "/gateway/probe").json()
        assert result["auth"] == "unverified" and result["modelCount"] == 1
        assert len(client.post(API + "/models", json={"config": gateway}).json()["models"]) == 1


def test_offline_assignment(tmp_path: Path) -> None:
    app = create_app(workspace=tmp_path)
    with TestClient(app) as client:
        bindings = {"roles": {"strategy": {"providerId": "offline", "modelId": OFFLINE}}}
        run = client.post(
            "/api/v1/experiments",
            json={"bindings": bindings, "max_evaluations": 2},
            headers={"Idempotency-Key": "bound-run"},
        )
        assert run.status_code == 200, run.text
        task = app.state.studio.store.get_task_input(run.json()["experiment_id"])
        assert task["options"]["bindings"] == bindings
        bindings["roles"]["strategy"]["modelId"] = "unsupported"
        rejected = client.post(
            "/api/v1/experiments",
            json={"bindings": bindings},
            headers={"Idempotency-Key": "invalid-binding"},
        )
        assert rejected.status_code == 422
