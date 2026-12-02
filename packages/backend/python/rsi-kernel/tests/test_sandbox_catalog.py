import asyncio
import json
import os
import sys
import tomllib
from pathlib import Path

import pytest
from ancrel_rsi_kernel.errors import SandboxCapabilityUnavailableError
from ancrel_rsi_kernel.export import manifest
from ancrel_rsi_kernel.ports.sandbox import SandboxExecutionSpec
from ancrel_rsi_kernel.sandbox import SubprocessSandboxRunner
from conftest import SCHEMAS
from jsonschema import Draft202012Validator
from referencing import Registry, Resource


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("field", "required"),
    [
        ("network_policy", "deny"),
        ("max_memory_mb", 16),
        ("os_isolation", True),
        ("max_cpu_seconds", 1),
    ],
)
async def test_f8_capability_refusal_before_start(
    tmp_path: Path, field: str, required: object
) -> None:
    runner = SubprocessSandboxRunner()
    marker = tmp_path / "scheduled"
    limits = runner.declared_capabilities().model_copy(update={field: required})
    spec = SandboxExecutionSpec(
        argv=[
            sys.executable,
            "-c",
            "from pathlib import Path;import sys;Path(sys.argv[1]).touch()",
            str(marker),
        ],
        requirements=limits,
        timeout_seconds=1,
    )
    with pytest.raises(SandboxCapabilityUnavailableError) as error:
        await runner.run(spec)
    assert error.value.http_status == 503 and not marker.exists()


@pytest.mark.asyncio
async def test_process_group_timeout_stops_descendant(tmp_path: Path) -> None:
    runner = SubprocessSandboxRunner()
    started, late = tmp_path / "started", tmp_path / "late"
    child = (
        "from pathlib import Path;import sys,time;Path(sys.argv[1]).touch();"
        "time.sleep(1.3);Path(sys.argv[2]).touch()"
    )
    parent = (
        "import subprocess,sys,time;subprocess.Popen([sys.executable,'-c',*sys.argv[1:]]);"
        "time.sleep(10)"
    )
    spec = SandboxExecutionSpec(
        argv=[sys.executable, "-c", parent, child, str(started), str(late)],
        requirements=runner.declared_capabilities(),
        timeout_seconds=1,
    )
    result = await asyncio.wait_for(runner.run(spec), timeout=4)
    assert result.exit_code == 124 and started.exists()
    await asyncio.sleep(0.6)
    assert not late.exists()


@pytest.mark.asyncio
async def test_output_cap_is_shared_between_stdout_stderr() -> None:
    runner = SubprocessSandboxRunner(max_output_bytes=100)
    spec = SandboxExecutionSpec(
        argv=[sys.executable, "-c", "import os;os.write(1,b'a'*50);os.write(2,b'b'*200000)"],
        requirements=runner.declared_capabilities().model_copy(update={"max_output_bytes": 60}),
        timeout_seconds=5,
    )
    result = await runner.run(spec)
    assert result.exit_code == 125
    assert len(result.stdout.encode()) + len(result.stderr.encode()) == 60


@pytest.mark.asyncio
async def test_temp_workspace_and_minimal_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SYNTHETIC_HOST_SECRET", "sentinel")
    runner = SubprocessSandboxRunner()
    spec = SandboxExecutionSpec(
        argv=[
            sys.executable,
            "-c",
            "import json,os;print(json.dumps([os.getcwd(),os.getenv('SYNTHETIC_HOST_SECRET'),"
            "os.getpid()==os.getpgrp()]))",
        ],
        requirements=runner.declared_capabilities(),
        timeout_seconds=3,
    )
    result = await runner.run(spec)
    directory, inherited, own_group = json.loads(result.stdout)
    assert result.exit_code == 0 and inherited is None and own_group
    assert directory != os.getcwd() and not await asyncio.to_thread(Path(directory).exists)


def test_catalog_export_and_wire_vectors() -> None:
    root = SCHEMAS.parent
    package = root / "packages/backend/python/rsi-kernel"
    registry = Registry().with_resources(
        (p.name, Resource.from_contents(json.loads(p.read_text())))
        for p in SCHEMAS.glob("*.v1.json")
    )
    export = json.loads((package / "ancrel.export.json").read_text())
    assert manifest() == export
    assert (
        export["version"]
        == tomllib.loads((package / "pyproject.toml").read_text())["project"]["version"]
    )
    assert (root / export["contractRef"].lstrip("/")).is_file()
    for schema, record in [
        (
            "catalog-descriptor.v1.json",
            json.loads((root / "catalog/items/be.rsi-kernel.json").read_text()),
        ),
        ("backend-export.v1.json", export),
    ]:
        Draft202012Validator(
            json.loads((SCHEMAS / schema).read_text()), registry=registry
        ).validate(record)
    for number in (3, 6, 7, 8):
        path = next((SCHEMAS / "golden-vectors/rsi-v1").glob(f"{number:02}-*.json"))
        vector = json.loads(path.read_text())
        check = Draft202012Validator(
            json.loads((SCHEMAS / vector["schema"]).read_text()), registry=registry
        )
        for record in vector["records"]:
            check.validate(record)
