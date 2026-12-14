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
from process_gate import assert_cleanup, child_script, listener

from test_support import ROOT, schema_validator
from test_support.vectors import records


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
@pytest.mark.parametrize("cancel", [False, True], ids=["timeout", "cancel"])
async def test_process_group_stops_descendant(cancel: bool) -> None:
    runner = SubprocessSandboxRunner()
    parent = "import subprocess,sys;subprocess.run([sys.executable,'-c',sys.argv[1]],check=True)"
    with listener() as server:
        spec = SandboxExecutionSpec(
            argv=[sys.executable, "-c", parent, child_script(server)],
            requirements=runner.declared_capabilities(),
            timeout_seconds=30,
        )
        await assert_cleanup(server, runner.run(spec), cancel=cancel)


@pytest.mark.asyncio
async def test_subprocess_real_timeout() -> None:
    runner = SubprocessSandboxRunner()
    spec = SandboxExecutionSpec(
        argv=[sys.executable, "-c", "import signal; signal.pause()"],
        requirements=runner.declared_capabilities(),
        timeout_seconds=1,
    )
    assert (await asyncio.wait_for(runner.run(spec), timeout=15)).exit_code == 124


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
    root = ROOT
    package = root / "packages/backend/python/rsi-kernel"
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
        schema_validator(schema).validate(record)
    for key in ("03", "06", "07", "08"):
        assert records(key)
