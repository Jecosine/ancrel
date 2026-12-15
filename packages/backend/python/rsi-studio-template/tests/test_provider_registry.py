import json
from pathlib import Path

import httpx
import pytest
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_studio_template.adapters.ontology import initial_bundle
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.provider_registry import OFFLINE
from ancrel_rsi_studio_template.search_model import offline_edit
from fastapi.testclient import TestClient

from test_support import sealed_example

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


@pytest.mark.parametrize("secret", ["abc123", KEY])
def test_public_label_across_rotation(tmp_path: Path, secret: str) -> None:
    with TestClient(create_app(workspace=tmp_path)) as client:
        gateway = client.get(API).json()[1]
        url = API + "/gateway"
        unsafe = {**gateway, "label": "Public " + secret}
        replace = {"action": "replace", "key": secret}
        result = client.put(url, json={"config": unsafe, **replace})
        assert result.status_code == 422 and secret not in result.text
        assert client.get(API).json()[1] == gateway
        saved = client.put(url, json={"config": gateway, **replace})
        assert saved.status_code == 200
        for edit in [
            {"action": "keep"},
            {"action": "clear"},
            {"action": "replace", "key": "replacement-key"},
        ]:
            result = client.put(url, json={"config": unsafe, **edit})
            assert result.status_code == 422 and secret not in result.text
            public = client.get(API)
            assert secret not in public.text and public.json()[1] == saved.json()
        rotated = client.put(
            url, json={"config": gateway, "action": "replace", "key": "replacement-key"}
        )
        assert rotated.status_code == 200
        assert client.get(API).json()[1] == rotated.json()
        cleared = client.put(url, json={"config": gateway, "action": "clear"})
        assert cleared.status_code == 200 and client.get(API).json()[1] == gateway


@pytest.mark.parametrize("fixed", [True, False])
def test_strategy_run_and_compare(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fixed: bool
) -> None:
    def gateway(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer " + KEY
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "approved"}, {"id": "catalog-only"}]})
        assert json.loads(request.content)["model"] == "approved"
        content = json.dumps({"rationale": "Keep format", "full_payload": initial_bundle()})
        return httpx.Response(
            200,
            json={
                "model": "approved",
                "choices": [{"message": {"content": content}}],
                "usage": {"prompt_tokens": 125, "completion_tokens": 80},
            },
        )

    monkeypatch.setenv("PROMPT_STUDIO_GATEWAY_URL", "https://approved.example/v1")
    monkeypatch.setenv("PROMPT_STUDIO_GATEWAY_MODEL", "approved")
    for side in ("INPUT", "OUTPUT"):
        monkeypatch.setenv("PROMPT_STUDIO_" + side + "_USD_PER_MILLION", "1")
    monkeypatch.setattr(
        "ancrel_rsi_studio_template.provider_registry.PinnedGateway",
        lambda *_: httpx.MockTransport(gateway),
    )
    provider = OfflineStubProvider(script=offline_edit) if fixed else None
    with (
        sealed_example("be.rsi-studio-template/sealed_holdout", tmp_path / "sealed") as sealed,
        TestClient(
            create_app(workspace=tmp_path, model_provider=provider, sealed_dir=sealed)
        ) as client,
    ):
        strategy = API + "/strategy"
        setup = client.get(strategy).json()
        assert setup["locked"] is fixed
        assert setup["choices"] == [
            {"providerId": "offline", "modelId": "offline-v1" if fixed else OFFLINE}
        ]
        options = {}
        if not fixed:
            profile = client.get(API).json()[1]
            assert (
                client.put(
                    API + "/gateway", json={"config": profile, "action": "replace", "key": KEY}
                ).status_code
                == 200
            )
            assert len(client.post(API + "/gateway/models").json()["models"]) == 2
            choices = client.get(strategy).json()["choices"]
            assert choices[1:] == [{"providerId": "gateway", "modelId": "approved"}]
            options["bindings"] = {"roles": {"strategy": choices[1]}}
        for i, path in enumerate(["/api/v1/experiments", "/api/v1/experiments/compare"]):
            invalid = (
                {"providerId": "gateway", "modelId": "catalog-only"}
                if not fixed
                else setup["choices"][0]
            )
            rejected = client.post(
                path,
                json={"bindings": {"roles": {"strategy": invalid}}},
                headers={"Idempotency-Key": f"reject-{i}"},
            )
            assert rejected.status_code == 422
            result = client.post(
                path,
                json={**options, "max_evaluations": 2, "max_generations": 2},
                headers={"Idempotency-Key": f"run-{i}"},
            )
            assert result.status_code == 200, result.text
        if not fixed:
            assert (
                client.put(
                    API + "/gateway", json={"config": profile, "action": "clear"}
                ).status_code
                == 200
            )
            assert client.get(strategy).json() == setup
