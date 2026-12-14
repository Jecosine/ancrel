"""Test-only OCI transport for known synthetic fixtures. No isolation is provided."""

import json
import os
import signal
import subprocess
import sys
from pathlib import Path
from uuid import uuid4


def main() -> None:
    root = Path(__file__).parent
    args = sys.argv[1:]
    with (root / "calls.jsonl").open("a") as stream:
        stream.write(json.dumps(args) + "\n")
    if args[0] == "--host":
        args = args[2:]
    if args[0] == "info":
        print("linux 2")
    elif args[0] == "run":
        cid = uuid4().hex * 2
        (root / cid).write_text(json.dumps(args))
        print(cid)
    elif args[0] == "rm":
        (root / args[-1]).unlink(missing_ok=True)
    elif args[0] == "exec":
        flags = json.loads((root / args[1]).read_text())
        if args[2] == "/bin/cat":
            if args[3].endswith("cpu.max"):
                rate = float(next(f[7:] for f in flags if f.startswith("--cpus=")))
                memory = int(next(f[9:-1] for f in flags if f.startswith("--memory=")))
                print(round(rate * 100000), 100000)
                print(memory * 1024**2, 0, 64, sep="\n")
            else:
                print("usage_usec 375000\nuser_usec 300000\n17825792")
        else:
            mode = (root / "mode").read_text()
            if mode == "timeout":
                signal.pause()
            elif mode == "overflow":
                os.write(1, b"x" * 65537)
            elif args[2:6] == ["python", "-IB", "/workspace/runner_entry.py", "/cases/cases.jsonl"]:
                folder = Path(
                    next(
                        f.removesuffix(":/workspace:ro")
                        for f in flags
                        if f.endswith(":/workspace:ro")
                    )
                )
                cases = Path(
                    next(f.removesuffix(":/cases:ro") for f in flags if f.endswith(":/cases:ro"))
                )
                argv = [
                    sys.executable,
                    "-IB",
                    str(folder / "runner_entry.py"),
                    str(cases / "cases.jsonl"),
                    *args[6:],
                ]
                if mode == "reorder" and not (root / "reordered").exists():
                    (root / "reordered").touch()
                    result = json.loads(subprocess.check_output(argv))
                    result["answers"][0].reverse()
                    print(json.dumps(result))
                else:
                    os.execv(sys.executable, argv)
            else:
                sys.exit(2)
    else:
        sys.exit(2)


if __name__ == "__main__":
    main()
