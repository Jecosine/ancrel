import asyncio
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from adapter import prepare, tiers
from ancrel_rsi_solver_starter.tiers import Execution


async def main() -> None:
    with TemporaryDirectory() as root:
        folder = Path(root) / "candidate"
        node = prepare(Path(sys.argv[1]),folder)
        for tier in tiers(folder, Execution("dev_trusted_local", None)):
            result = await tier(node,operation_id="demo",scenario=None)
            print(result.model_dump_json(indent=2))
            if result.verdict != "passed":
                raise SystemExit(1)


if __name__=="__main__":
    asyncio.run(main())
