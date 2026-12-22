"""Ledger tests: BP-001/002/003/006, child quotas, family limits, exact-once settlement."""

from __future__ import annotations

import math
from decimal import Decimal
from pathlib import Path

import pytest
from ancrel_research_workflow.errors import (
    InsufficientBudgetError,
    ReconciliationRequiredError,
)
from ancrel_research_workflow.ledger import (
    SqliteRootBudgetLedger,
    init_family_cap,
    init_root_caps,
    seconds_to_ms_ceil,
    seconds_to_ms_floor,
    usd_to_micros_ceil,
    usd_to_micros_floor,
)
from ancrel_research_workflow.models import Budget, ProbePlan, digest_value
from ancrel_research_workflow.ports import Dispatch, Guard, Observation
from ancrel_research_workflow.store import WorkflowStore
from ancrel_task_runtime.models import RunLease

H = "a" * 64
T = "2026-12-22T01:30:00.000000Z"


def _make_plan(branch_id: str, worst_calls: int) -> ProbePlan:
    return ProbePlan(
        kind="ProbePlan",
        root_id="root-1",
        mission_id="mission-1",
        mission_version=1,
        branch_id=branch_id,
        plan_id=f"plan-{branch_id}",
        hypothesis_ids=("h1",),
        sample_set_id="ss1",
        sample_digest=H,
        eval_digest=H,
        policy_digest=H,
        recipe_digest=H,
        baseline_digest=H,
        controls=("G1", "G2", "G3"),
        analysis_digest=H,
        decision_rule="compare error rate",
        stop_conditions=("budget exhausted",),
        driver_id="fake",
        seed=42,
        worst_case=Budget(calls=worst_calls),
        expires_at="2027-01-01T00:00:00Z",
    )


def _setup_store(
    tmp_path: Path, *, calls_cap: int = 240, tokens_cap: int = 983040
) -> WorkflowStore:
    store = WorkflowStore(tmp_path / "tasks.sqlite3")
    store.migrate(check_task_runtime=False)
    with store.write_tx() as (conn, _):
        conn.execute(
            """
            INSERT INTO wf_root (
                root_id, scope_id, mission_id, mission_version, active_branch_id,
                paused, pause_generation, auth_version, next_seq, admissions_frozen,
                policy_digest, created_at, updated_at
            ) VALUES ('root-1', 'scope-1', 'mission-1', 1, 'b1', 0, 1, 1, 1, 0, ?, ?, ?)
            """,
            (H, T, T),
        )
        init_root_caps(conn, "root-1", Budget(calls=calls_cap, llm_tokens=tokens_cap))
    return store


def _guard(branch_id: str = "b1", approval_id: str = "appr-1") -> Guard:
    return Guard(
        root_id="root-1",
        branch_id=branch_id,
        mission_version=1,
        auth_version=1,
        pause_generation=1,
        lock_digest=H,
        approval_id=approval_id,
        lease=RunLease(task_id="t1", run_id="r1", lease_owner="w1", fence=1),
    )


def _dispatch(
    op_id: str, branch_id: str, ceiling: Budget, *, quota_id: str | None = None
) -> Dispatch:
    plan = _make_plan(branch_id, ceiling.calls or 1)
    p_digest = digest_value(plan)
    req_digest = digest_value(["fake", op_id, p_digest, H, ceiling.as_dict()])
    return Dispatch(
        guard=_guard(branch_id),
        operation_id=op_id,
        driver_id="fake",
        plan=plan,
        quota_id=quota_id,
        ceiling=ceiling,
        input_digest=H,
        request_digest=req_digest,
    )


def test_decimal_unit_conversions() -> None:
    assert seconds_to_ms_ceil(Decimal("1.0001")) == 1001
    assert seconds_to_ms_floor(Decimal("1.0009")) == 1000
    assert usd_to_micros_ceil(Decimal("0.0000011")) == 2
    assert usd_to_micros_floor(Decimal("0.0000019")) == 1


def test_case_b_group_merge_arithmetic_and_child_quota_close(tmp_path: Path) -> None:
    # BP-001: 80 -> 72 groups, K: 60 -> 54, calls: 240 -> 216, tokens: 983040 -> 884736
    assert math.ceil(0.75 * 80) == 60
    assert math.ceil(0.75 * 72) == 54
    assert 3 * 80 == 240 and 3 * 72 == 216
    assert 240 * 4096 == 983040 and 216 * 4096 == 884736

    store = _setup_store(tmp_path, calls_cap=240, tokens_cap=983040)
    with store.write_tx() as (conn, _):
        ledger = SqliteRootBudgetLedger(conn, actor="host", now_iso=T)
        assert ledger.allocate(_guard("b1"), "q-plan-v2", Budget(calls=216)) is True
        # Identical replay returns False
        assert ledger.allocate(_guard("b1"), "q-plan-v2", Budget(calls=216)) is False
        # Root available is now 24 (240 - 216 held)
        assert ledger.available("root-1").calls == 24
        assert ledger.available("root-1", quota_id="q-plan-v2").calls == 216

        req = _dispatch("op-1", "b1", Budget(calls=3), quota_id="q-plan-v2")
        assert ledger.reserve(req, authorized_step_id="step-1") is True
        # Child reservation MUST NOT double-debit root
        assert ledger.available("root-1").calls == 24
        assert ledger.available("root-1", quota_id="q-plan-v2").calls == 213

        obs = Observation(
            operation_id="op-1",
            request_digest=req.request_digest,
            state="completed",
            external_id="ext-1",
            actual=Budget(calls=2),
            result_digest=H,
            receipt_digest="b" * 64,
        )
        assert ledger.settle(obs) is True
        # Exact-once: duplicate settlement is a no-op returning False
        assert ledger.settle(obs) is False
        # Per SPI §3A: root (spent=2, held=214, avail=24), child (spent=2, held=0, avail=214)
        assert ledger.available("root-1").calls == 24
        assert ledger.available("root-1", quota_id="q-plan-v2").calls == 214

        assert ledger.close("root-1", "q-plan-v2") is True
        # Repeated close is a no-op
        assert ledger.close("root-1", "q-plan-v2") is False
        # After close, unspent 214 returned -> root available is 238 (240 - 2)
        assert ledger.available("root-1").calls == 238
    store.close()


def test_bp002_215_vs_216_atomic_reject_no_leak(tmp_path: Path) -> None:
    store = _setup_store(tmp_path, calls_cap=240, tokens_cap=983040)
    with store.write_tx() as (conn, _):
        ledger = SqliteRootBudgetLedger(conn, actor="host", now_iso=T)
        # Spend 25 directly so 215 remains
        r_prior = _dispatch("op-prior", "b1", Budget(calls=25))
        assert ledger.reserve(r_prior) is True
        assert ledger.settle(
            Observation(
                operation_id="op-prior",
                request_digest=r_prior.request_digest,
                state="completed",
                external_id="e-0",
                actual=Budget(calls=25),
                result_digest=H,
                receipt_digest="c" * 64,
            )
        )
        assert ledger.available("root-1").calls == 215

        # Request 216 calls + 100 tokens: calls fails -> tokens MUST NOT be held!
        r_fail = _dispatch("op-216", "b1", Budget(calls=216, llm_tokens=100))
        with pytest.raises(InsufficientBudgetError):
            ledger.reserve(r_fail)
        avail = ledger.available("root-1")
        assert avail.calls == 215
        assert avail.llm_tokens == 983040
    store.close()


def test_bp003_multi_branch_27_used_213_remaining(tmp_path: Path) -> None:
    store = _setup_store(tmp_path, calls_cap=240)
    with store.write_tx() as (conn, _):
        ledger = SqliteRootBudgetLedger(conn, actor="host", now_iso=T)
        for op_id, br, amt in (("op-a", "branch-main-v1", 9), ("op-b", "branch-alt-v1b", 18)):
            req = _dispatch(op_id, br, Budget(calls=amt))
            assert ledger.reserve(req) is True
            assert ledger.settle(
                Observation(
                    operation_id=op_id,
                    request_digest=req.request_digest,
                    state="completed",
                    external_id=op_id,
                    actual=Budget(calls=amt),
                    result_digest=H,
                    receipt_digest=digest_value(op_id),
                )
            )
        assert ledger.available("root-1").calls == 213
        with pytest.raises(InsufficientBudgetError):
            ledger.reserve(_dispatch("op-v2", "branch-dedup-v2", Budget(calls=216)))
        assert ledger.available("root-1").calls == 213
    store.close()


def test_bp006_unknown_retains_hold_and_conflicting_receipt_quarantines(tmp_path: Path) -> None:
    store = _setup_store(tmp_path, calls_cap=3600)
    with store.write_tx() as (conn, _):
        ledger = SqliteRootBudgetLedger(conn, actor="host", now_iso=T)
        req = _dispatch("op-gpu", "b1", Budget(calls=300))
        assert ledger.reserve(req) is True
        # Unknown observation leaves hold intact
        assert (
            ledger.settle(
                Observation(
                    operation_id="op-gpu",
                    request_digest=req.request_digest,
                    state="unknown",
                    external_id="ext-gpu",
                    actual=None,
                    result_digest=None,
                    receipt_digest=None,
                )
            )
            is False
        )
        assert ledger.available("root-1").calls == 3300

        # Conflicting terminal receipts quarantine the operation
        obs1 = Observation(
            operation_id="op-gpu",
            request_digest=req.request_digest,
            state="completed",
            external_id="ext-gpu",
            actual=Budget(calls=250),
            result_digest=H,
            receipt_digest="1" * 64,
        )
        assert ledger.settle(obs1) is True
        obs_conflict = Observation(
            operation_id="op-gpu",
            request_digest=req.request_digest,
            state="completed",
            external_id="ext-gpu",
            actual=Budget(calls=290),
            result_digest=H,
            receipt_digest="2" * 64,
        )
        with pytest.raises(ReconciliationRequiredError):
            ledger.settle(obs_conflict)
        row = conn.execute(
            "SELECT state FROM wf_operation WHERE operation_id = 'op-gpu'"
        ).fetchone()
        assert row["state"] == "quarantined"
    store.close()


def test_family_window_quota_survives_branch_switch(tmp_path: Path) -> None:
    store = _setup_store(tmp_path, calls_cap=100)
    with store.write_tx() as (conn, _):
        init_family_cap(
            conn, root_id="root-1", family_id="sealed-a", window_id="w1", unit="calls", cap=2
        )
        ledger = SqliteRootBudgetLedger(conn, actor="host", now_iso=T)
        r1 = _dispatch("op-f1", "b1", Budget(calls=2))
        assert ledger.reserve(r1, family_id="sealed-a", window_id="w1") is True
        # Switching to b2 cannot reset sealed-a/w1 limit
        r2 = _dispatch("op-f2", "b2", Budget(calls=1))
        with pytest.raises(InsufficientBudgetError, match="Family/window limit"):
            ledger.reserve(r2, family_id="sealed-a", window_id="w1")
    store.close()
