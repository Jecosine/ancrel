"""Two-connection SQLite race tests: pause vs dispatch, late ack, and zero-side-effect replay."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from ancrel_research_workflow.approvals import record_grant
from ancrel_research_workflow.engine import ResearchWorkflowEngine, compute_request_digest
from ancrel_research_workflow.errors import LeaseValidationError, PausedStaleGenerationError
from ancrel_research_workflow.ledger import SqliteRootBudgetLedger
from ancrel_research_workflow.models import (
    Budget,
    Mission,
    ProbePlan,
    RunPin,
    digest_value,
    format_utc,
)
from ancrel_research_workflow.ports import Dispatch, Guard, Observation
from ancrel_research_workflow.store import WorkflowStore
from ancrel_rsi_kernel.models import CommandContext
from ancrel_task_runtime.models import RunLease
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore, stamp

H = "a" * 64
NOW = datetime(2026, 12, 22, 1, 30, 0, tzinfo=UTC)


class CountingFakeDriver:
    def __init__(self) -> None:
        self.submits: list[str] = []
        self.reconciles: list[str] = []
        self.pending_obs: dict[str, Observation] = {}

    @property
    def driver_id(self) -> str:
        return "fake"

    def estimate(self, plan: ProbePlan, *, input_digest: str) -> Budget:
        return plan.worst_case

    async def submit(
        self, operation_id: str, plan: ProbePlan, *, input_digest: str, ceiling: Budget
    ) -> Observation:
        self.submits.append(operation_id)
        obs = self.pending_obs.get(operation_id)
        if obs is not None:
            return obs
        req_digest = compute_request_digest(
            "fake", operation_id, digest_value(plan), input_digest, ceiling
        )
        return Observation(
            operation_id=operation_id,
            request_digest=req_digest,
            state="completed",
            external_id=f"ext-{operation_id}",
            actual=ceiling,
            result_digest=H,
            receipt_digest=digest_value(f"rcpt-{operation_id}"),
        )

    async def inspect(self, operation_id: str) -> Observation:
        return self.pending_obs[operation_id]

    async def cancel(self, operation_id: str) -> Observation:
        return self.pending_obs[operation_id]

    async def reconcile(self, operation_id: str) -> Observation:
        self.reconciles.append(operation_id)
        return self.pending_obs[operation_id]


def _ctx(actor: str = "owner") -> CommandContext:
    return CommandContext(
        command_id="cmd-1",
        trace_id="trace-1",
        scope_id="scope-1",
        actor=actor,
        capabilities=["pause", "resume", "probe.run"],
        idempotency_key=None,
        base_revision=None,
    )


def _mission() -> Mission:
    return Mission(
        kind="Mission",
        root_id="root-1",
        mission_id="m1",
        mission_version=1,
        scope_id="scope-1",
        beneficiary="team",
        purpose="verify pause linearization",
        allowed_sources=("src-1",),
        deadline="2027-01-01T00:00:00Z",
        authorized_cap=Budget(calls=240),
        stop_actors=("owner",),
        stop_conditions=("pause",),
        policy_digest=H,
    )


def _plan(branch_id: str = "b1", calls: int = 3) -> ProbePlan:
    return ProbePlan(
        kind="ProbePlan",
        root_id="root-1",
        mission_id="m1",
        mission_version=1,
        branch_id=branch_id,
        plan_id="plan-1",
        hypothesis_ids=("h1",),
        sample_set_id="ss1",
        sample_digest=H,
        eval_digest=H,
        policy_digest=H,
        recipe_digest=H,
        baseline_digest=H,
        controls=("G1",),
        analysis_digest=H,
        decision_rule="rule",
        stop_conditions=("stop",),
        driver_id="fake",
        seed=1,
        worst_case=Budget(calls=calls),
        expires_at="2027-01-01T00:00:00Z",
    )


def _seed_task_and_pin(db_path: Path, store: WorkflowStore, *, lease_expires: datetime) -> RunLease:
    task_store = SQLiteTaskStore(db_path, clock=lambda: NOW)
    task_store.migrate()
    with store.write_tx() as (conn, _):
        conn.execute(
            """
            INSERT INTO tasks (
                task_id, scope_id, task_type, status, active_run_id, last_event_seq,
                input_digest, input_json, trace_id, created_by, created_at, updated_at
            ) VALUES (
                't1', 'scope-1', 'research.probe', 'running', 'r1', 0,
                ?, '{}', 'tr', 'owner', ?, ?
            )
            """,
            (H, stamp(NOW), stamp(NOW)),
        )
        conn.execute(
            """
            INSERT INTO runs (run_id, task_id, attempt, status, lease_owner, fence,
                              lease_expires_at, checkpoint_ref, error)
            VALUES ('r1', 't1', 1, 'running', 'w1', 1, ?, NULL, NULL)
            """,
            (stamp(lease_expires),),
        )
        WorkflowStore.insert_run_pin(
            conn,
            RunPin(
                kind="RunPin",
                scope_id="scope-1",
                task_id="t1",
                run_id="r1",
                manifest_digest=H,
                lock_digest=H,
                pinned_at=format_utc(NOW),
            ),
        )
    return RunLease(task_id="t1", run_id="r1", lease_owner="w1", fence=1)


@pytest.mark.asyncio
async def test_pause_wins_blocks_dispatch_and_late_ack_binds_old_gen(tmp_path: Path) -> None:
    db_path = tmp_path / "tasks.sqlite3"
    # Two independent SQLite connections simulating racing pause and dispatch workers
    store_pause = WorkflowStore(db_path, clock=lambda: NOW)
    store_dispatch = WorkflowStore(db_path, clock=lambda: NOW)
    store_dispatch.migrate(check_task_runtime=False)
    lease = _seed_task_and_pin(db_path, store_dispatch, lease_expires=NOW + timedelta(seconds=60))

    driver = CountingFakeDriver()
    eng_pause = ResearchWorkflowEngine(store_pause, drivers={"fake": driver})
    eng_dispatch = ResearchWorkflowEngine(store_dispatch, drivers={"fake": driver})
    eng_dispatch.init_root(_mission(), branch_id="b1", lock_digest=H, actor="owner")
    with store_dispatch.write_tx() as (conn, _):
        record_grant(
            conn,
            root_id="root-1",
            principal="owner",
            role="admin",
            action="pause",
            now_iso=format_utc(NOW),
        )

    # Reserve an in-flight gen-1 op BEFORE pause commits
    plan = _plan()
    ceiling = Budget(calls=3)
    op1_req = compute_request_digest("fake", "op-gen1-010", digest_value(plan), H, ceiling)
    with store_dispatch.write_tx() as (conn, _):
        ledger = SqliteRootBudgetLedger(conn, actor="owner", now_iso=format_utc(NOW))
        ledger.reserve(
            Dispatch(
                guard=Guard("root-1", "b1", 1, 1, 1, H, "a1", lease),
                operation_id="op-gen1-010",
                driver_id="fake",
                plan=plan,
                quota_id=None,
                ceiling=ceiling,
                input_digest=H,
                request_digest=op1_req,
            )
        )

    # Connection A: pause commits first -> gen becomes 2
    res = eng_pause.pause(_ctx("owner"), root_id="root-1", expected_generation=1)
    assert res["pause_generation"] == 2

    # Connection B: dispatch attempt with stale gen 1 MUST fail with ZERO physical submits
    op2_req = compute_request_digest("fake", "op-gen1-011", digest_value(plan), H, ceiling)
    with pytest.raises(PausedStaleGenerationError):
        await eng_dispatch.dispatch(
            _ctx("owner"),
            Dispatch(
                guard=Guard("root-1", "b1", 1, 1, 1, H, "a1", lease),
                operation_id="op-gen1-011",
                driver_id="fake",
                plan=plan,
                quota_id=None,
                ceiling=ceiling,
                input_digest=H,
                request_digest=op2_req,
            ),
        )
    assert driver.submits == []

    # Late ack for op-gen1-010 settles strictly against old gen 1 with is_late=1
    late_obs = Observation(
        operation_id="op-gen1-010",
        request_digest=op1_req,
        state="completed",
        external_id="ext-10",
        actual=Budget(calls=3),
        result_digest=H,
        receipt_digest="d" * 64,
    )
    driver.pending_obs["op-gen1-010"] = late_obs
    await eng_dispatch.reconcile(_ctx("owner"), "op-gen1-010")
    with store_dispatch.readonly_tx() as conn:
        op_row = conn.execute(
            "SELECT pause_generation, is_late, state "
            "FROM wf_operation WHERE operation_id = 'op-gen1-010'"
        ).fetchone()
        assert op_row["pause_generation"] == 1
        assert op_row["is_late"] == 1
        assert op_row["state"] == "completed"
        bal = conn.execute(
            "SELECT spent, held, cap - spent - held AS avail "
            "FROM wf_balance WHERE root_id = 'root-1'"
        ).fetchone()
        assert (bal["spent"], bal["held"], bal["avail"]) == (3, 0, 237)

    # Read-only replay produces ordered events with ZERO driver submits or mutations
    submits_before = len(driver.submits)
    reconciles_before = len(driver.reconciles)
    events = eng_dispatch.replay(_ctx("owner"), "root-1")
    assert [e["event_type"] for e in events] == [
        "root.initialized",
        "research.paused",
        "operation.settled_late",
    ]
    assert len(driver.submits) == submits_before
    assert len(driver.reconciles) == reconciles_before

    store_pause.close()
    store_dispatch.close()


@pytest.mark.asyncio
async def test_expired_lease_exact_now_rejected(tmp_path: Path) -> None:
    db_path = tmp_path / "tasks.sqlite3"
    store = WorkflowStore(db_path, clock=lambda: NOW)
    store.migrate(check_task_runtime=False)
    # Lease expires EXACTLY at NOW -> must fail (> :now predicate)
    lease = _seed_task_and_pin(db_path, store, lease_expires=NOW)
    driver = CountingFakeDriver()
    eng = ResearchWorkflowEngine(store, drivers={"fake": driver})
    eng.init_root(_mission(), branch_id="b1", lock_digest=H, actor="owner")
    plan = _plan()
    ceiling = Budget(calls=3)
    req_d = compute_request_digest("fake", "op-exp", digest_value(plan), H, ceiling)
    with pytest.raises(LeaseValidationError):
        await eng.dispatch(
            _ctx("owner"),
            Dispatch(
                guard=Guard("root-1", "b1", 1, 1, 1, H, "a1", lease),
                operation_id="op-exp",
                driver_id="fake",
                plan=plan,
                quota_id=None,
                ceiling=ceiling,
                input_digest=H,
                request_digest=req_d,
            ),
        )
    assert driver.submits == []
    store.close()
