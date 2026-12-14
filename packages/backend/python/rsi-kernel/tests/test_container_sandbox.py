import asyncio
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from ancrel_rsi_kernel.errors import SandboxCapabilityUnavailableError
from ancrel_rsi_kernel.ports.sandbox import SandboxCapability, SandboxExecutionSpec
from ancrel_rsi_kernel.sandbox import ContainerSandboxRunner
from ancrel_rsi_studio_template.durable_tasks import EvaluationTasks
from process_gate import assert_cleanup, child_script, listener

IMAGE = "registry.example/solver@sha256:" + "1" * 64
NEEDS = SandboxCapability(
    os_isolation=True,
    network_policy="deny",
    read_only_root=True,
    max_cpu_seconds=2,
    max_output_bytes=128,
    max_memory_mb=32,
    max_concurrency=1,
)
SHIM = """import json, os, sys, signal
from pathlib import Path
root = Path(__file__).parent
args = sys.argv[1:]
with (root / 'log').open('a') as f:
    f.write(json.dumps(args) + '\\n')
if args[0] in ('--host', '--url'):
    args = args[2:]
if args[0] == 'info':
    if (root / 'offline').exists():
        sys.exit(1)
    print('linux v2 true' if Path(__file__).name == 'podman' else 'linux 2')
elif args[0] == 'run':
    (root / 'flags').write_text(json.dumps(args))
    (root / 'live').touch()
    print('a' * 64)
elif args[0] == 'rm':
    (root / 'live').unlink(missing_ok=True)
elif args[2] == '/bin/cat':
    if args[3].endswith('cpu.max'):
        flags = json.loads((root / 'flags').read_text())
        rate = float(next(s.split('=')[1] for s in flags if s.startswith('--cpus=')))
        print(round(rate * 100000), 100000)
        print('max' if (root / 'unbounded').exists() else 33554432)
        print(0)
        print(64)
    else:
        print('usage_usec 375000')
        print('user_usec 300000')
        print(17825792)
elif args[2] == 'sleep':
    (root / 'exec-active').touch()
    exec((root / 'gate.py').read_text())
elif args[2] == 'large':
    os.write(1, b'x' * 256)
    signal.pause()
else:
    print('candidate result')
"""


def make_shim(tmp_path: Path, backend: str) -> Path:
    binary = tmp_path / backend
    binary.write_text(f"#!{sys.executable}\n" + SHIM)
    binary.chmod(0o755)
    return binary


@pytest.mark.asyncio
@pytest.mark.parametrize("backend", ["docker", "podman"])
async def test_oci_flags_measurements_and_scheduler(tmp_path: Path, backend: str) -> None:
    runtime = make_shim(tmp_path, backend)
    runner = ContainerSandboxRunner(IMAGE, runtime_binary=str(runtime), socket="/daemon.sock")
    tasks = EvaluationTasks.__new__(EvaluationTasks)
    tasks.sandbox = runner
    assert tasks.requirements({"sandbox": NEEDS.model_dump()}).network_policy == "deny"
    spec = SandboxExecutionSpec(
        argv=["work", "--argument"],
        requirements=NEEDS,
        timeout_seconds=3,
        candidate_directory=str(tmp_path),
        case_directory=str(tmp_path),
    )
    result = await runner.run(spec)
    assert result.exit_code == 0 and result.stdout == "candidate result\n"
    assert result.runtime_backend == backend and result.wall_seconds and result.wall_seconds > 0
    assert result.cpu_seconds == 0.375 and result.peak_memory_mb == 17.0
    flags = json.loads((tmp_path / "flags").read_text())
    assert {
        "--rm",
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges:true",
        "--user",
        "65534:65534",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,size=64m",
        "--memory=32m",
        "--memory-swap=32m",
        "--pids-limit=64",
        f"{tmp_path}:/workspace:ro",
        f"{tmp_path}:/cases:ro",
        IMAGE,
    } <= set(flags)
    rate = float(next(s.split("=")[1] for s in flags if s.startswith("--cpus=")))
    assert 0 < rate < 1
    log = [json.loads(line) for line in (tmp_path / "log").read_text().splitlines()]
    assert all(
        cmd[:2] == ["--host" if backend == "docker" else "--url", "unix:///daemon.sock"]
        for cmd in log
    )
    assert log[-1][2:] == ["rm", "-f", "a" * 64]
    assert not (tmp_path / "live").exists()


@pytest.mark.asyncio
async def test_unhealthy_refuses_scheduling_and_execution(tmp_path: Path) -> None:
    runner = ContainerSandboxRunner(IMAGE, runtime_binary=str(make_shim(tmp_path, "docker")))
    tasks = EvaluationTasks.__new__(EvaluationTasks)
    tasks.sandbox = runner
    spec = SandboxExecutionSpec(argv=["work"], requirements=NEEDS, timeout_seconds=1)
    assert runner.declared_capabilities().runtime_healthy is True
    (tmp_path / "offline").touch()
    expected = {"unmet": ["os_isolation", "network_policy", "read_only_root", "runtime_healthy"]}
    with pytest.raises(SandboxCapabilityUnavailableError) as schedule:
        tasks.requirements({"sandbox": NEEDS.model_dump()})
    with pytest.raises(SandboxCapabilityUnavailableError) as execution:
        await runner.run(spec)
    assert schedule.value.details == execution.value.details == expected
    assert execution.value.http_status == 503 and execution.value.retryable
    assert not (tmp_path / "flags").exists()


@pytest.mark.asyncio
async def test_oci_combined_output_cleanup(tmp_path: Path) -> None:
    runner = ContainerSandboxRunner(IMAGE, runtime_binary=str(make_shim(tmp_path, "docker")))
    result = await runner.run(
        SandboxExecutionSpec(argv=["large"], requirements=NEEDS, timeout_seconds=30)
    )
    assert result.exit_code == 125
    assert not (tmp_path / "live").exists()
    assert len(result.stdout.encode()) + len(result.stderr.encode()) == NEEDS.max_output_bytes


@pytest.mark.asyncio
async def test_oci_missing_cgroup_clean_up(tmp_path: Path) -> None:
    runner = ContainerSandboxRunner(IMAGE, runtime_binary=str(make_shim(tmp_path, "docker")))
    spec = SandboxExecutionSpec(argv=["sleep"], requirements=NEEDS, timeout_seconds=30)
    (tmp_path / "unbounded").touch()
    with pytest.raises(SandboxCapabilityUnavailableError, match="cgroup"):
        await runner.run(spec)
    assert not (tmp_path / "exec-active").exists() and not (tmp_path / "live").exists()


@pytest.mark.asyncio
@pytest.mark.parametrize("cancel", [False, True], ids=["timeout", "cancel"])
async def test_oci_exec_cleanup(tmp_path: Path, cancel: bool) -> None:
    runner = ContainerSandboxRunner(IMAGE, runtime_binary=str(make_shim(tmp_path, "docker")))
    spec = SandboxExecutionSpec(argv=["sleep"], requirements=NEEDS, timeout_seconds=30)
    with listener() as server:
        (tmp_path / "gate.py").write_text(child_script(server))
        await assert_cleanup(server, runner.run(spec), cancel=cancel)
    assert not (tmp_path / "live").exists()


def linux_docker() -> bool:
    if sys.platform != "linux" or not shutil.which("docker"):
        return False
    try:
        return subprocess.run(["docker", "info"], capture_output=True, timeout=5).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


@pytest.mark.skipif(
    os.getenv("ANCREL_REQUIRE_CONTAINER_RUNTIME") != "1" and not linux_docker(),
    reason="requires a healthy Linux Docker daemon",
)
@pytest.mark.asyncio
async def test_linux_docker_isolation_limits_and_cleanup(tmp_path: Path) -> None:
    assert linux_docker(), "required Linux Docker daemon unavailable"
    tag = "python:3.12-alpine"
    await asyncio.to_thread(subprocess.run, ["docker", "pull", tag], check=True, timeout=120)
    image = (
        await asyncio.to_thread(
            subprocess.check_output,
            ["docker", "image", "inspect", "--format", "{{.Id}}", tag],
            text=True,
        )
    ).strip()
    runner = ContainerSandboxRunner(image, runtime_binary="docker")
    await asyncio.to_thread(tmp_path.chmod, 0o755)
    (tmp_path / "input").write_text("approved")
    script = (
        "import os,pathlib;"
        "assert os.getuid()==65534 and os.listdir('/sys/class/net')==['lo'];"
        "assert os.statvfs('/').f_flag & os.ST_RDONLY;"
        "assert os.statvfs('/cases').f_flag & os.ST_RDONLY;"
        "assert pathlib.Path('/cases/input').read_text()=='approved';print('isolated')"
    )
    req = NEEDS.model_copy(update={"max_memory_mb": 64, "max_cpu_seconds": 15})
    spec = SandboxExecutionSpec(
        argv=["python", "-c", script],
        requirements=req,
        timeout_seconds=10,
        candidate_directory=str(tmp_path),
        case_directory=str(tmp_path),
    )
    result = await runner.run(spec)
    assert result.exit_code == 0 and result.stdout.strip() == "isolated"
    assert result.cpu_seconds and result.cpu_seconds > 0
    assert result.peak_memory_mb and result.peak_memory_mb > 0
    for script, timeout, code in [
        ("import signal;signal.pause()", 5, 124),
        ("print('x'*4096)", 10, 125),
        ("bytearray(160*1024*1024)", 10, 137),
    ]:
        result = await runner.run(
            spec.model_copy(
                update={
                    "argv": ["python", "-c", script],
                    "timeout_seconds": timeout,
                }
            )
        )
        assert result.exit_code == code
