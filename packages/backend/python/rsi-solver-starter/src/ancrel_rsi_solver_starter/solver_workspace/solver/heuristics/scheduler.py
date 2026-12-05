"""Serial schedule generation with seeded order-neighborhood search."""

import random
from typing import Any

SEARCH_FAMILY = "greedy"
ITERATIONS = 8


def place(case: dict[str, Any], order: list[int]) -> tuple[int, list[list[int]]]:
    """Pack at time zero or a previous completion, when resources become available."""
    jobs = case["jobs"]
    machines = case["machines"]
    slots: list[list[tuple[int, int, frozenset[str]]]] = [[] for _ in machines]
    result: list[list[int]] = []
    score = 0
    for index in order:
        cpu, ram, duration, tag, weight = jobs[index]
        choices = []
        for machine, (max_cpu, max_ram) in enumerate(machines):
            if cpu > max_cpu or ram > max_ram:
                continue
            timeline = slots[machine]
            for start in range(len(timeline) + 1):
                if all(
                    used_cpu + cpu <= max_cpu and used_ram + ram <= max_ram and tag not in tags
                    for used_cpu, used_ram, tags in timeline[start : start + duration]
                ):
                    choices.append((start, machine))
                    break
        start, machine = min(choices)
        timeline = slots[machine]
        end = start + duration
        timeline.extend([(0, 0, frozenset())] * max(0, end - len(timeline)))
        for tick in range(start, end):
            used_cpu, used_ram, tags = timeline[tick]
            timeline[tick] = used_cpu + cpu, used_ram + ram, tags | {tag}
        result.append([index, machine, start])
        score = max(score, weight * end)
    return score, sorted(result)


def search(case: dict[str, Any], seed: int, family: str, iterations: int) -> list[list[int]]:
    rng = random.Random(seed)
    order = list(range(len(case["jobs"])))
    threshold = case.get("priority_threshold", 0)
    if threshold:
        order.sort(key=lambda i: case["jobs"][i][4] < threshold)
    best, schedule = place(case, order)
    if family == "greedy" or len(order) < 2:
        return schedule
    order.sort(key=lambda i: (-case["jobs"][i][4], -case["jobs"][i][2], i))
    seen = set()
    for _ in range(iterations):
        score, candidate = place(case, order)
        if score < best:
            best, schedule = score, candidate
        seen.add(tuple(order))
        neighbor = order.copy()
        i, j = rng.sample(range(len(order)), 2)
        neighbor[i], neighbor[j] = neighbor[j], neighbor[i]
        if family == "tabu_like":
            if tuple(neighbor) in seen:
                rng.shuffle(neighbor)
            order = neighbor
        elif place(case, neighbor)[0] <= score:
            order = neighbor
    return schedule


def solve(case: dict[str, Any], seed: int) -> list[list[int]]:
    return search(case, seed, SEARCH_FAMILY, ITERATIONS)
