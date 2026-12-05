"""Read development inputs inside the runner. Emit placements for independent host scoring."""

import cProfile
import json
import pstats
import resource
import runpy
import sys
from pathlib import Path
from time import perf_counter, process_time


def main() -> None:
    case_file, seed, count = sys.argv[1:]
    source = Path(__file__).parent / "solver/heuristics/scheduler.py"
    sys.path.insert(0, str(Path(__file__).parent))
    module = runpy.run_path(str(source))
    rows = [json.loads(s) for s in Path(case_file).read_text().splitlines()][: int(count)]
    params = source.with_name("parameters.json")
    if params.exists():
        threshold = json.loads(params.read_text())["priority_threshold"]
        rows = [{**row, "priority_threshold": threshold} for row in rows]
    watch = cProfile.Profile(timer=process_time)
    started, cpu = perf_counter(), process_time()
    with watch:
        answers = [module["solve"](row, int(seed)) for row in rows]
    elapsed, charged = perf_counter() - started, process_time() - cpu
    profile = pstats.Stats(watch).get_stats_profile().func_profiles
    hotspots = [
        {
            "path": "solver/heuristics/scheduler.py",
            "function": name,
            "cpu_seconds": stats.tottime,
            "calls": int(stats.ncalls.split("/")[0]),
        }
        for name, stats in profile.items()
        if stats.file_name == str(source)
    ]
    scale = 1024**2 if sys.platform == "darwin" else 1024
    hotspots.sort(key=lambda row: float(str(row["cpu_seconds"])), reverse=True)
    print(
        json.dumps(
            {
                "answers": answers,
                "search_family": module["SEARCH_FAMILY"],
                "solve_ms": elapsed * 1000,
                "cpu": charged,
                "memory_mb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / scale,
                "hotspots": hotspots[:5],
            }
        )
    )


if __name__ == "__main__":
    main()
