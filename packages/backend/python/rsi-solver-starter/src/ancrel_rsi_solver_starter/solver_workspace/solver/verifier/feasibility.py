"""Independent sweep-line proof for half-open placement intervals [start, end)."""

from typing import Any

from ancrel_rsi_evolution.models import CounterexampleTrace
from pydantic import JsonValue


def verify(case: dict[str, Any], schedule: object, repeated: object) -> CounterexampleTrace | None:
    jobs, machines = case["jobs"], case["machines"]

    def fail(name: str, summary: str, **details: JsonValue) -> CounterexampleTrace:
        return CounterexampleTrace(
            case_id=case["id"], invariant_name=name, summary=summary, details=details
        )

    def check(rows: object) -> CounterexampleTrace | None:
        if not isinstance(rows, list) or len(rows) != len(jobs):
            return fail("assignment", "Expected one placement per job", expected=len(jobs))
        seen = set()
        events: dict[tuple[int, int], list[tuple[int, int]]] = {}
        for row in rows:
            if not isinstance(row, list) or len(row) != 3 or any(type(x) is not int for x in row):
                return fail("assignment", "Placement must contain three integers")
            job, machine, start = row
            if job in seen or not 0 <= job < len(jobs):
                return fail("assignment", "Duplicate or unknown job", job=job)
            if not 0 <= machine < len(machines) or start < 0 or start > 2**31 - 1:
                return fail("assignment", "Invalid machine or start slot", job=job)
            seen.add(job)
            events.setdefault((machine, start), []).append((1, job))
            events.setdefault((machine, start + jobs[job][2]), []).append((-1, job))
        active: dict[int, set[int]] = {}
        for (machine, slot), changes in sorted(events.items()):
            running = active.setdefault(machine, set())
            for direction, job in sorted(changes):
                if direction < 0:
                    running.remove(job)
                else:
                    running.add(job)
            tags = [jobs[j][3] for j in running]
            for dimension, resource in enumerate(("cpu", "ram")):
                used = sum(jobs[j][dimension] for j in running)
                if used > machines[machine][dimension]:
                    return fail(
                        "capacity",
                        "Resource capacity exceeded",
                        machine=machine,
                        slot=slot,
                        resource=resource,
                        usage=used,
                        capacity=machines[machine][dimension],
                        jobs=[j for j in sorted(running)],
                    )
            if len(tags) != len(set(tags)):
                return fail(
                    "conflict",
                    "Overlapping jobs share an exclusion tag",
                    machine=machine,
                    slot=slot,
                    jobs=[j for j in sorted(running)],
                )
        return None

    violation = check(schedule) or check(repeated)
    if violation:
        return violation
    if schedule != repeated:
        return fail("determinism", "Two independent executions with the same seed differ")
    return None


def weighted_makespan(case: dict[str, Any], schedule: list[list[int]]) -> int:
    return max(
        (start + int(case["jobs"][j][2])) * int(case["jobs"][j][4]) for j, _, start in schedule
    )


def lower_bound(case: dict[str, Any]) -> int:
    """All jobs with weight >= w must finish by score / w in every feasible schedule."""
    jobs = case["jobs"]
    bound = max(job[2] * job[4] for job in jobs)
    for weight in {job[4] for job in jobs}:
        for dim in (0, 1):
            work = sum(j[dim] * j[2] for j in jobs if j[4] >= weight)
            capacity = sum(m[dim] for m in case["machines"])
            bound = max(bound, weight * ((work + capacity - 1) // capacity))
    return int(bound)
