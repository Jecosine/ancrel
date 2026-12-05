import argparse
import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory

from adapter import cascade, prepare, tiers
from ancrel_rsi_kernel.sandbox import ContainerSandboxRunner
from ancrel_rsi_solver_starter.cascade import DisabledJudge
from ancrel_rsi_solver_starter.tiers import Execution


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    parser.add_argument("--image", help="Evaluate a Linux binary in this digest-pinned image")
    args = parser.parse_args()
    with TemporaryDirectory() as root:
        folder = Path(root) / "candidate"
        node = prepare(args.binary, folder)
        if args.image:
            execution = Execution("production", ContainerSandboxRunner(args.image))
            result = await cascade(folder, execution, DisabledJudge()).evaluate_cascade(
                node, operation_id="native-dev"
            )
            print(result.model_dump_json(indent=2))
            if any(t.verdict != "passed" for t in result.tier_outcomes[:2]):
                raise SystemExit(1)
            return
        for tier in tiers(folder, Execution("dev_trusted_local", None)):
            result = await tier(node, operation_id="demo", scenario=None)
            print(result.model_dump_json(indent=2))
            if result.verdict != "passed":
                raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
