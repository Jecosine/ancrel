import runpy
from pathlib import Path

import pytest
from ancrel_rsi_solver_starter.tiers import Execution

from test_support import copy_example


@pytest.mark.asyncio
async def test_native_binary_protocol_and_veto(tmp_path: Path) -> None:
    wrapper = copy_example("be.rsi-solver-starter/native_cli_wrapper", tmp_path / "native")
    adapter = runpy.run_path(str(wrapper / "adapter.py"))
    mock = tmp_path / "mock-solver"
    mock.write_text("""#!/usr/bin/env python3
import sys,json
assert sys.argv[1:] == ["--seed","17"]
case=json.load(sys.stdin)
rows=[]
start=0
for i,(cpu,ram,duration,tag,weight) in enumerate(case["jobs"]):
    for machine,(c,r) in enumerate(case["machines"]):
        if c>=cpu and r>=ram:
            rows.append([i,machine,start])
            start+=duration
            break
print(json.dumps(rows))
""")
    mock.chmod(0o755)
    folder = tmp_path / "frozen"
    node = adapter["prepare"](mock, folder)
    first, second = adapter["tiers"](folder, Execution("dev_trusted_local", None))
    for tier in (first, second):
        outcome = await tier(node, operation_id="native", scenario=None)
        assert outcome.verdict == "passed" and outcome.trust_level == "untrusted"
    bad = tmp_path / "bad"
    mock.write_text("#!/bin/sh\necho '[]'\n")
    node = adapter["prepare"](mock, bad)
    first, _ = adapter["tiers"](bad, Execution("dev_trusted_local", None))
    outcome = await first(node, operation_id="invalid", scenario=None)
    assert outcome.verdict == "failed" and outcome.counterexamples[0].invariant_name == "assignment"
