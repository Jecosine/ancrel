"""Transaction-bound RootBudgetLedger: integer units, child quotas, exact-once settlement."""

from __future__ import annotations

import json
import sqlite3
from decimal import ROUND_CEILING, ROUND_FLOOR, Decimal
from uuid import uuid4

from ancrel_task_runtime.models import Sha256

from .errors import (
    InsufficientBudgetError,
    ReconciliationRequiredError,
    ResearchWorkflowError,
)
from .models import BUDGET_UNITS, MAX_SAFE_INT, Budget, canonical_json
from .ports import Dispatch, Guard, Observation

_TERMINAL_STATES = frozenset({"completed", "failed", "cancelled", "never_sent"})


def seconds_to_ms_ceil(seconds: Decimal | str | int) -> int:
    val = int((Decimal(str(seconds)) * Decimal(1000)).to_integral_value(rounding=ROUND_CEILING))
    return _check_safe_int(val, "ms ceiling")


def seconds_to_ms_floor(seconds: Decimal | str | int) -> int:
    val = int((Decimal(str(seconds)) * Decimal(1000)).to_integral_value(rounding=ROUND_FLOOR))
    return _check_safe_int(val, "ms floor")


def usd_to_micros_ceil(usd: Decimal | str | int) -> int:
    val = int((Decimal(str(usd)) * Decimal(1_000_000)).to_integral_value(rounding=ROUND_CEILING))
    return _check_safe_int(val, "usd_micros ceiling")


def usd_to_micros_floor(usd: Decimal | str | int) -> int:
    val = int((Decimal(str(usd)) * Decimal(1_000_000)).to_integral_value(rounding=ROUND_FLOOR))
    return _check_safe_int(val, "usd_micros floor")


def _check_safe_int(val: int, label: str) -> int:
    if val < 0 or val > MAX_SAFE_INT:
        raise InsufficientBudgetError(f"Budget value out of range for {label}: {val}")
    return val


def init_root_caps(conn: sqlite3.Connection, root_id: str, cap: Budget) -> None:
    """Initialize root wf_balance rows from a Mission's authorized_cap."""
    for unit, amount in cap.as_dict().items():
        _check_safe_int(amount, unit)
        conn.execute(
            """
            INSERT INTO wf_balance (root_id, unit, cap, spent, held)
            VALUES (?, ?, ?, 0, 0)
            ON CONFLICT(root_id, unit) DO NOTHING
            """,
            (root_id, unit, amount),
        )


def init_family_cap(
    conn: sqlite3.Connection,
    *,
    root_id: str,
    family_id: str,
    window_id: str,
    unit: str,
    cap: int,
) -> None:
    _check_safe_int(cap, f"{family_id}:{window_id}:{unit}")
    conn.execute(
        """
        INSERT INTO wf_family_balance (root_id, family_id, window_id, unit, cap, spent, held)
        VALUES (?, ?, ?, ?, ?, 0, 0)
        ON CONFLICT(root_id, family_id, window_id, unit) DO NOTHING
        """,
        (root_id, family_id, window_id, unit, cap),
    )


class SqliteRootBudgetLedger:
    """Construct per existing workflow write transaction. Never commits or begins transactions."""

    def __init__(
        self,
        conn: sqlite3.Connection,
        *,
        actor: str,
        now_iso: str,
    ) -> None:
        self._conn = conn
        self._actor = actor
        self._now_iso = now_iso

    def available(self, root_id: str, *, quota_id: str | None = None) -> Budget:
        if quota_id is None:
            rows = self._conn.execute(
                "SELECT unit, cap - spent - held AS avail FROM wf_balance WHERE root_id = ?",
                (root_id,),
            ).fetchall()
        else:
            rows = self._conn.execute(
                """
                SELECT unit, cap - spent - held AS avail
                FROM wf_quota_balance WHERE root_id = ? AND quota_id = ?
                """,
                (root_id, quota_id),
            ).fetchall()
        out = {str(r["unit"]): int(r["avail"]) for r in rows}
        if not out:
            return Budget(calls=0)
        return Budget.from_dict(out)

    def _assert_not_frozen(self, root_id: str) -> None:
        row = self._conn.execute(
            "SELECT admissions_frozen FROM wf_root WHERE root_id = ?",
            (root_id,),
        ).fetchone()
        if row is None:
            raise ResearchWorkflowError(f"Unknown root_id: {root_id}", reason="ERR_NOT_FOUND")
        if int(row["admissions_frozen"]) == 1:
            raise ReconciliationRequiredError(
                f"Admissions frozen for root {root_id} pending reconciliation"
            )

    def allocate(
        self,
        guard: Guard,
        quota_id: str,
        ceiling: Budget,
        *,
        plan_digest: Sha256 | None = None,
    ) -> bool:
        """Allocate child quota Q from root: root (0, +Q), child initialized (0, 0, cap=Q)."""
        self._assert_not_frozen(guard.root_id)
        existing = self._conn.execute(
            "SELECT branch_id, plan_digest, approval_id, state "
            "FROM wf_quota WHERE root_id = ? AND quota_id = ?",
            (guard.root_id, quota_id),
        ).fetchone()
        target_plan_digest = plan_digest or "0" * 64
        vec = ceiling.as_dict()
        if existing is not None:
            if (
                existing["branch_id"] == guard.branch_id
                and existing["approval_id"] == guard.approval_id
                and existing["plan_digest"] == target_plan_digest
            ):
                # Verify exact same caps
                cur_rows = self._conn.execute(
                    "SELECT unit, cap FROM wf_quota_balance WHERE root_id = ? AND quota_id = ?",
                    (guard.root_id, quota_id),
                ).fetchall()
                cur_caps = {str(r["unit"]): int(r["cap"]) for r in cur_rows}
                if cur_caps == vec:
                    return False
            raise InsufficientBudgetError(
                f"Quota {quota_id!r} already exists with different binding or caps"
            )

        # Savepoint so multi-unit failure rolls back cleanly without leaking partial holds
        sp = f"sp_alloc_{uuid4().hex[:12]}"
        self._conn.execute(f"SAVEPOINT {sp}")
        try:
            self._conn.execute(
                """
                INSERT INTO wf_quota (
                    root_id, quota_id, branch_id, plan_digest, approval_id, state, created_at
                ) VALUES (?, ?, ?, ?, ?, 'open', ?)
                """,
                (
                    guard.root_id,
                    quota_id,
                    guard.branch_id,
                    target_plan_digest,
                    guard.approval_id,
                    self._now_iso,
                ),
            )
            for unit, amount in vec.items():
                if unit not in BUDGET_UNITS:
                    raise InsufficientBudgetError(f"Unknown budget unit: {unit}")
                cur = self._conn.execute(
                    """
                    UPDATE wf_balance SET held = held + ?
                    WHERE root_id = ? AND unit = ?
                      AND ? >= 0 AND ? <= cap - spent - held
                    """,
                    (amount, guard.root_id, unit, amount, amount),
                )
                if cur.rowcount != 1:
                    raise InsufficientBudgetError(
                        f"Insufficient root balance for unit {unit!r}: requested {amount}"
                    )
                self._conn.execute(
                    """
                    INSERT INTO wf_quota_balance (root_id, quota_id, unit, cap, spent, held)
                    VALUES (?, ?, ?, ?, 0, 0)
                    """,
                    (guard.root_id, quota_id, unit, amount),
                )
            self._conn.execute(f"RELEASE SAVEPOINT {sp}")
            return True
        except Exception:
            self._conn.execute(f"ROLLBACK TO SAVEPOINT {sp}")
            self._conn.execute(f"RELEASE SAVEPOINT {sp}")
            raise

    def reserve(
        self,
        request: Dispatch,
        *,
        authorized_step_id: str | None = None,
        plan_digest: Sha256 | None = None,
        family_id: str | None = None,
        window_id: str | None = None,
    ) -> bool:
        """Reserve R at root or inside an open child quota. Returns False on identical replay."""
        guard = request.guard
        self._assert_not_frozen(guard.root_id)
        step_id = authorized_step_id or request.operation_id
        p_digest = plan_digest or _plan_digest(request)

        # Check existing operation_id
        existing = self._conn.execute(
            """
            SELECT root_id, branch_id, quota_id, driver_id, request_digest, input_digest,
                   approval_id, lock_digest, plan_digest, authorized_step_id
            FROM wf_operation WHERE operation_id = ?
            """,
            (request.operation_id,),
        ).fetchone()
        if existing is not None:
            if (
                existing["root_id"] == guard.root_id
                and existing["branch_id"] == guard.branch_id
                and existing["quota_id"] == request.quota_id
                and existing["driver_id"] == request.driver_id
                and existing["request_digest"] == request.request_digest
                and existing["input_digest"] == request.input_digest
                and existing["approval_id"] == guard.approval_id
                and existing["lock_digest"] == guard.lock_digest
            ):
                return False
            raise ResearchWorkflowError(
                f"Operation {request.operation_id} already exists with different binding",
                reason="ERR_IDEMPOTENCY_KEY_PAYLOAD_DRIFT",
            )

        # Guard against retries of the same authorized step using a fresh operation_id
        dup_step = self._conn.execute(
            """
            SELECT operation_id FROM wf_operation
            WHERE root_id = ? AND plan_digest = ? AND authorized_step_id = ?
            """,
            (guard.root_id, p_digest, step_id),
        ).fetchone()
        if dup_step is not None:
            raise ResearchWorkflowError(
                f"Step {step_id!r} for plan {p_digest} already bound to "
                f"operation {dup_step['operation_id']}",
                reason="ERR_DUPLICATE_STEP",
            )

        vec = request.ceiling.as_dict()
        sp = f"sp_res_{uuid4().hex[:12]}"
        self._conn.execute(f"SAVEPOINT {sp}")
        try:
            if request.quota_id is not None:
                qrow = self._conn.execute(
                    "SELECT state, branch_id FROM wf_quota WHERE root_id = ? AND quota_id = ?",
                    (guard.root_id, request.quota_id),
                ).fetchone()
                if qrow is None or qrow["state"] != "open":
                    raise InsufficientBudgetError(
                        f"Child quota {request.quota_id!r} is missing or not open"
                    )
                if qrow["branch_id"] != guard.branch_id:
                    raise InsufficientBudgetError(
                        f"Child quota {request.quota_id!r} does not belong to "
                        f"branch {guard.branch_id!r}"
                    )
                for unit, amount in vec.items():
                    cur = self._conn.execute(
                        """
                        UPDATE wf_quota_balance SET held = held + ?
                        WHERE root_id = ? AND quota_id = ? AND unit = ?
                          AND ? >= 0 AND ? <= cap - spent - held
                        """,
                        (amount, guard.root_id, request.quota_id, unit, amount, amount),
                    )
                    if cur.rowcount != 1:
                        raise InsufficientBudgetError(
                            f"Insufficient child quota balance for unit {unit!r}: "
                            f"requested {amount}"
                        )
            else:
                for unit, amount in vec.items():
                    cur = self._conn.execute(
                        """
                        UPDATE wf_balance SET held = held + ?
                        WHERE root_id = ? AND unit = ?
                          AND ? >= 0 AND ? <= cap - spent - held
                        """,
                        (amount, guard.root_id, unit, amount, amount),
                    )
                    if cur.rowcount != 1:
                        raise InsufficientBudgetError(
                            f"Insufficient root balance for unit {unit!r}: requested {amount}"
                        )

            # Enforce family/window query limits if specified
            if family_id is not None and window_id is not None:
                for unit, amount in vec.items():
                    frow = self._conn.execute(
                        """
                        SELECT 1 FROM wf_family_balance
                        WHERE root_id = ? AND family_id = ? AND window_id = ? AND unit = ?
                        """,
                        (guard.root_id, family_id, window_id, unit),
                    ).fetchone()
                    if frow is not None:
                        fcur = self._conn.execute(
                            """
                            UPDATE wf_family_balance SET held = held + ?
                            WHERE root_id = ? AND family_id = ? AND window_id = ? AND unit = ?
                              AND ? >= 0 AND ? <= cap - spent - held
                            """,
                            (amount, guard.root_id, family_id, window_id, unit, amount, amount),
                        )
                        if fcur.rowcount != 1:
                            raise InsufficientBudgetError(
                                f"Family/window limit exceeded for {family_id}/{window_id}/{unit}"
                            )

            self._conn.execute(
                """
                INSERT INTO wf_operation (
                    operation_id, root_id, branch_id, quota_id, driver_id, plan_digest,
                    authorized_step_id, input_digest, request_digest, approval_id, lock_digest,
                    pause_generation, auth_version, family_id, window_id, external_id,
                    state, is_late, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'reserved', 0, ?, ?)
                """,
                (
                    request.operation_id,
                    guard.root_id,
                    guard.branch_id,
                    request.quota_id,
                    request.driver_id,
                    p_digest,
                    step_id,
                    request.input_digest,
                    request.request_digest,
                    guard.approval_id,
                    guard.lock_digest,
                    guard.pause_generation,
                    guard.auth_version,
                    family_id,
                    window_id,
                    self._now_iso,
                    self._now_iso,
                ),
            )
            for unit, amount in vec.items():
                self._conn.execute(
                    "INSERT INTO wf_reservation (operation_id, unit, amount) VALUES (?, ?, ?)",
                    (request.operation_id, unit, amount),
                )
            self._conn.execute(f"RELEASE SAVEPOINT {sp}")
            return True
        except Exception:
            self._conn.execute(f"ROLLBACK TO SAVEPOINT {sp}")
            self._conn.execute(f"RELEASE SAVEPOINT {sp}")
            raise

    def settle(self, observation: Observation) -> bool:
        """Exact-once settlement. Unknown/timeout leaves holds intact; conflicts quarantine."""
        op = self._conn.execute(
            """
            SELECT root_id, branch_id, quota_id, request_digest, state, pause_generation,
                   auth_version, family_id, window_id, external_id
            FROM wf_operation WHERE operation_id = ?
            """,
            (observation.operation_id,),
        ).fetchone()
        if op is None:
            raise ResearchWorkflowError(
                f"Unknown operation_id: {observation.operation_id}", reason="ERR_NOT_FOUND"
            )
        if op["request_digest"] != observation.request_digest:
            self._record_incident(
                str(op["root_id"]),
                observation.operation_id,
                "request_digest_mismatch",
                {
                    "expected": op["request_digest"],
                    "got": observation.request_digest,
                },
            )
            raise ReconciliationRequiredError(
                f"Receipt request_digest mismatch for operation {observation.operation_id}"
            )

        # Non-terminal observations (running / unknown) MUST leave holds intact
        if observation.state in ("running", "unknown"):
            self._conn.execute(
                """
                UPDATE wf_operation
                SET state = ?, external_id = COALESCE(?, external_id), updated_at = ?
                WHERE operation_id = ? AND state IN ('reserved', 'running', 'unknown')
                """,
                (
                    observation.state,
                    observation.external_id,
                    self._now_iso,
                    observation.operation_id,
                ),
            )
            return False

        if observation.state not in _TERMINAL_STATES:
            raise ResearchWorkflowError(f"Unsupported observation state: {observation.state!r}")
        if observation.actual is None or observation.receipt_digest is None:
            raise ReconciliationRequiredError(
                f"Terminal settlement for {observation.operation_id} "
                "requires actual and receipt_digest"
            )

        actual_dict = observation.actual.as_dict()
        actual_json = canonical_json(actual_dict)

        # Compare against any existing settlement before arithmetic
        prev = self._conn.execute(
            "SELECT receipt_digest, terminal_state, actual_json "
            "FROM wf_settlement WHERE operation_id = ?",
            (observation.operation_id,),
        ).fetchone()
        if prev is not None:
            if (
                prev["receipt_digest"] == observation.receipt_digest
                and prev["terminal_state"] == observation.state
                and prev["actual_json"] == actual_json
            ):
                return False
            self._record_incident(
                str(op["root_id"]),
                observation.operation_id,
                "conflicting_terminal_receipt",
                {
                    "previous_receipt_digest": prev["receipt_digest"],
                    "previous_actual": json.loads(str(prev["actual_json"])),
                    "new_receipt_digest": observation.receipt_digest,
                    "new_actual": actual_dict,
                },
            )
            self._conn.execute(
                "UPDATE wf_operation SET state = 'quarantined', updated_at = ? "
                "WHERE operation_id = ?",
                (self._now_iso, observation.operation_id),
            )
            raise ReconciliationRequiredError(
                f"Conflicting terminal receipt for operation {observation.operation_id}"
            )

        reserved_rows = self._conn.execute(
            "SELECT unit, amount FROM wf_reservation WHERE operation_id = ?",
            (observation.operation_id,),
        ).fetchall()
        reserved = {str(r["unit"]): int(r["amount"]) for r in reserved_rows}

        # Receipt must cover every reserved unit exactly, with no unexpected units
        if set(actual_dict.keys()) != set(reserved.keys()):
            self._record_incident(
                str(op["root_id"]),
                observation.operation_id,
                "unit_set_mismatch",
                {"reserved": sorted(reserved.keys()), "actual": sorted(actual_dict.keys())},
            )
            raise ReconciliationRequiredError(
                f"Actual units {sorted(actual_dict)} do not match reserved units {sorted(reserved)}"
            )

        # If actual > reserved on any unit: freeze admissions, retain hold, record incident!
        overages = {
            u: (actual_dict[u], reserved[u]) for u in reserved if actual_dict[u] > reserved[u]
        }
        if overages:
            self._record_incident(
                str(op["root_id"]),
                observation.operation_id,
                "actual_exceeds_ceiling",
                {"overages": overages, "receipt_digest": observation.receipt_digest},
            )
            self._conn.execute(
                "UPDATE wf_root SET admissions_frozen = 1, updated_at = ? WHERE root_id = ?",
                (self._now_iso, op["root_id"]),
            )
            self._conn.execute(
                "UPDATE wf_operation SET state = 'quarantined', updated_at = ? "
                "WHERE operation_id = ?",
                (self._now_iso, observation.operation_id),
            )
            raise ReconciliationRequiredError(
                f"Actual cost exceeded reserved ceiling for {observation.operation_id}: {overages}"
            )

        # Check if settlement is late (paused, branch switched, or newer generation/auth_version)
        root_row = self._conn.execute(
            "SELECT active_branch_id, paused, pause_generation, auth_version "
            "FROM wf_root WHERE root_id = ?",
            (op["root_id"],),
        ).fetchone()
        is_late = 0
        if (
            root_row is None
            or int(root_row["paused"]) == 1
            or root_row["active_branch_id"] != op["branch_id"]
            or int(root_row["pause_generation"]) != int(op["pause_generation"])
            or int(root_row["auth_version"]) != int(op["auth_version"])
        ):
            is_late = 1

        # Atomic settlement transaction (inside caller's BEGIN IMMEDIATE)
        self._conn.execute(
            """
            INSERT INTO wf_settlement (
                operation_id, request_digest, receipt_digest, terminal_state,
                actual_json, result_digest, external_id, settled_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                observation.operation_id,
                observation.request_digest,
                observation.receipt_digest,
                observation.state,
                actual_json,
                observation.result_digest,
                observation.external_id,
                self._now_iso,
            ),
        )
        cur = self._conn.execute(
            """
            UPDATE wf_operation
            SET state = ?, external_id = COALESCE(?, external_id), is_late = ?, updated_at = ?
            WHERE operation_id = ? AND state IN ('reserved', 'running', 'unknown')
            """,
            (
                observation.state,
                observation.external_id,
                is_late,
                self._now_iso,
                observation.operation_id,
            ),
        )
        if cur.rowcount != 1:
            raise ReconciliationRequiredError(
                f"Operation {observation.operation_id} is not settleable from state {op['state']!r}"
            )

        root_id = str(op["root_id"])
        quota_id = op["quota_id"]
        if quota_id is not None:
            # Child actual A: child (+A, -R), root (+A, -A)
            for unit, r_amt in reserved.items():
                a_amt = actual_dict[unit]
                c_upd = self._conn.execute(
                    """
                    UPDATE wf_quota_balance
                    SET spent = spent + ?, held = held - ?
                    WHERE root_id = ? AND quota_id = ? AND unit = ? AND held >= ?
                    """,
                    (a_amt, r_amt, root_id, quota_id, unit, r_amt),
                )
                r_upd = self._conn.execute(
                    """
                    UPDATE wf_balance
                    SET spent = spent + ?, held = held - ?
                    WHERE root_id = ? AND unit = ? AND held >= ?
                    """,
                    (a_amt, a_amt, root_id, unit, a_amt),
                )
                if c_upd.rowcount != 1 or r_upd.rowcount != 1:
                    raise InsufficientBudgetError(f"Ledger invariant violated settling {unit!r}")
        else:
            # Direct actual A: root (+A, -R)
            for unit, r_amt in reserved.items():
                a_amt = actual_dict[unit]
                r_upd = self._conn.execute(
                    """
                    UPDATE wf_balance
                    SET spent = spent + ?, held = held - ?
                    WHERE root_id = ? AND unit = ? AND held >= ?
                    """,
                    (a_amt, r_amt, root_id, unit, r_amt),
                )
                if r_upd.rowcount != 1:
                    raise InsufficientBudgetError(f"Ledger invariant violated settling {unit!r}")

        if op["family_id"] is not None and op["window_id"] is not None:
            for unit, r_amt in reserved.items():
                a_amt = actual_dict[unit]
                self._conn.execute(
                    """
                    UPDATE wf_family_balance
                    SET spent = spent + ?, held = held - ?
                    WHERE root_id = ? AND family_id = ? AND window_id = ? AND unit = ? AND held >= ?
                    """,
                    (a_amt, r_amt, root_id, op["family_id"], op["window_id"], unit, r_amt),
                )
        return True

    def close(self, root_id: str, quota_id: str) -> bool:
        """Close drained child quota once when all ops are terminal and held == 0."""
        qrow = self._conn.execute(
            "SELECT state FROM wf_quota WHERE root_id = ? AND quota_id = ?",
            (root_id, quota_id),
        ).fetchone()
        if qrow is None:
            raise ResearchWorkflowError(f"Unknown quota {quota_id!r}", reason="ERR_NOT_FOUND")
        if qrow["state"] == "closed":
            return False

        # Ensure zero non-terminal operations remain in this quota
        open_ops = self._conn.execute(
            """
            SELECT COUNT(*) AS cnt FROM wf_operation
            WHERE root_id = ? AND quota_id = ?
              AND state IN ('reserved', 'running', 'unknown', 'quarantined')
            """,
            (root_id, quota_id),
        ).fetchone()
        if int(open_ops["cnt"]) > 0:
            raise ReconciliationRequiredError(
                f"Cannot close quota {quota_id!r}: {open_ops['cnt']} unsettled operations remain"
            )

        rows = self._conn.execute(
            "SELECT unit, cap, spent, held FROM wf_quota_balance "
            "WHERE root_id = ? AND quota_id = ?",
            (root_id, quota_id),
        ).fetchall()
        for r in rows:
            if int(r["held"]) != 0:
                raise ReconciliationRequiredError(
                    f"Cannot close quota {quota_id!r}: unit {r['unit']} still has held={r['held']}"
                )
            unspent = int(r["cap"]) - int(r["spent"])
            cur = self._conn.execute(
                """
                UPDATE wf_balance SET held = held - ?
                WHERE root_id = ? AND unit = ? AND held >= ?
                """,
                (unspent, root_id, r["unit"], unspent),
            )
            if cur.rowcount != 1:
                raise InsufficientBudgetError(
                    f"Failed to release unspent {unspent} for {r['unit']}"
                )

        self._conn.execute(
            """
            UPDATE wf_quota SET state = 'closed', closed_at = ?
            WHERE root_id = ? AND quota_id = ? AND state IN ('open', 'draining')
            """,
            (self._now_iso, root_id, quota_id),
        )
        return True

    def _record_incident(
        self, root_id: str, operation_id: str | None, kind: str, details: dict[str, object]
    ) -> None:
        self._conn.execute(
            """
            INSERT INTO wf_incident (
                incident_id, root_id, operation_id, kind, details_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                f"inc-{uuid4().hex[:16]}",
                root_id,
                operation_id,
                kind,
                canonical_json(details),
                self._now_iso,
            ),
        )


def _plan_digest(request: Dispatch) -> Sha256:
    from .models import digest_value

    return digest_value(request.plan)
