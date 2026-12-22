"""SharedWorkflowEngine: pause/dispatch linearization, post-commit submit, and read-only replay."""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import cast

from ancrel_rsi_kernel.models import CommandContext
from ancrel_task_runtime.models import JsonObject, Sha256

from .approvals import (
    ApprovalSubject,
    assert_live_grant,
    forbid_research_publish,
    invalidate_approvals_for_root,
    verify_approval,
)
from .errors import (
    CapabilityDeniedError,
    PausedStaleGenerationError,
    ResearchWorkflowError,
)
from .ledger import SqliteRootBudgetLedger, init_root_caps
from .models import Budget, Mission, digest_value, format_utc
from .ports import Dispatch, DriverAdapter, Observation
from .store import WorkflowStore


def compute_request_digest(
    driver_id: str,
    operation_id: str,
    plan_digest: Sha256,
    input_digest: Sha256,
    ceiling: Budget,
) -> Sha256:
    """SPI §2: H([driver_id, operation_id, H(plan), input_digest, ceiling])."""
    return digest_value([driver_id, operation_id, plan_digest, input_digest, ceiling.as_dict()])


class ResearchWorkflowEngine:
    """Concrete SharedWorkflowEngine backed by WorkflowStore (single WAL tasks.sqlite3)."""

    def __init__(
        self,
        store: WorkflowStore,
        *,
        drivers: Mapping[str, DriverAdapter] | None = None,
        expected_task_type: str = "research.probe",
        check_leases: bool = True,
    ) -> None:
        self.store = store
        self._drivers: dict[str, DriverAdapter] = dict(drivers or {})
        self._expected_task_type = expected_task_type
        self._check_leases = check_leases

    def register_driver(self, adapter: DriverAdapter) -> None:
        self._drivers[adapter.driver_id] = adapter

    def init_root(
        self,
        mission: Mission,
        *,
        branch_id: str,
        lock_digest: Sha256,
        actor: str,
    ) -> None:
        """Bootstrap a root, active branch, and root budget caps in one writer transaction."""
        with self.store.write_tx() as (conn, now):
            now_iso = format_utc(now)
            conn.execute(
                """
                INSERT INTO wf_root (
                    root_id, scope_id, mission_id, mission_version, active_branch_id,
                    paused, pause_generation, auth_version, next_seq, admissions_frozen,
                    policy_digest, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, 0, 1, 1, 1, 0, ?, ?, ?)
                """,
                (
                    mission.root_id,
                    mission.scope_id,
                    mission.mission_id,
                    mission.mission_version,
                    branch_id,
                    mission.policy_digest,
                    now_iso,
                    now_iso,
                ),
            )
            conn.execute(
                """
                INSERT INTO wf_branch (
                    root_id, branch_id, parent_branch_id, state, lock_digest, created_at, updated_at
                ) VALUES (?, ?, NULL, 'active', ?, ?, ?)
                """,
                (mission.root_id, branch_id, lock_digest, now_iso, now_iso),
            )
            init_root_caps(conn, mission.root_id, mission.authorized_cap)
            WorkflowStore.append_event(
                conn,
                root_id=mission.root_id,
                branch_id=branch_id,
                run_id=None,
                pause_generation=1,
                lock_digest=lock_digest,
                actor=actor,
                event_type="root.initialized",
                payload={
                    "mission_id": mission.mission_id,
                    "mission_version": mission.mission_version,
                },
                created_at=now_iso,
            )

    async def handle(self, verb: str, ctx: CommandContext, payload: JsonObject) -> JsonObject:
        forbid_research_publish(verb)
        if verb == "research.pause":
            root_id = _req_str(payload, "root_id")
            expected_gen = _req_int(payload, "expected_generation")
            reason = str(payload.get("reason", "human pause"))
            return self.pause(ctx, root_id=root_id, expected_generation=expected_gen, reason=reason)
        if verb == "research.resume":
            root_id = _req_str(payload, "root_id")
            expected_gen = _req_int(payload, "expected_generation")
            return self.resume(ctx, root_id=root_id, expected_generation=expected_gen)
        if verb == "research.switch_branch":
            root_id = _req_str(payload, "root_id")
            new_branch = _req_str(payload, "branch_id")
            expected_gen = _req_int(payload, "expected_generation")
            lock_digest = _req_str(payload, "lock_digest")
            return self.switch_branch(
                ctx,
                root_id=root_id,
                new_branch_id=new_branch,
                expected_generation=expected_gen,
                lock_digest=lock_digest,
            )
        raise CapabilityDeniedError(f"Unsupported research verb: {verb!r}")

    def pause(
        self,
        ctx: CommandContext,
        *,
        root_id: str,
        expected_generation: int,
        reason: str = "pause requested",
    ) -> JsonObject:
        """Single-TX pause: CAS on expected_generation, set paused=1, increment generation."""
        with self.store.write_tx() as (conn, now):
            now_iso = format_utc(now)
            assert_live_grant(
                conn,
                root_id=root_id,
                principal=ctx.actor,
                role=None,
                action="pause",
                now_iso=now_iso,
            )
            row = conn.execute(
                "SELECT active_branch_id, paused, pause_generation FROM wf_root WHERE root_id = ?",
                (root_id,),
            ).fetchone()
            if row is None:
                raise ResearchWorkflowError(f"Unknown root_id: {root_id}", reason="ERR_NOT_FOUND")
            cur_gen = int(row["pause_generation"])
            if cur_gen != expected_generation:
                raise PausedStaleGenerationError(
                    f"Pause CAS mismatch: expected {expected_generation}, current {cur_gen}"
                )
            new_gen = cur_gen + 1
            cur = conn.execute(
                """
                UPDATE wf_root
                SET paused = 1, pause_generation = ?, updated_at = ?
                WHERE root_id = ? AND pause_generation = ?
                """,
                (new_gen, now_iso, root_id, cur_gen),
            )
            if cur.rowcount != 1:
                raise PausedStaleGenerationError("Pause lost linearization race")
            seq = WorkflowStore.append_event(
                conn,
                root_id=root_id,
                branch_id=row["active_branch_id"],
                run_id=None,
                pause_generation=new_gen,
                lock_digest=None,
                actor=ctx.actor,
                event_type="research.paused",
                payload={"reason": reason, "previous_generation": cur_gen},
                created_at=now_iso,
            )
            return {
                "root_id": root_id,
                "paused": True,
                "pause_generation": new_gen,
                "seq": seq,
            }

    def resume(
        self,
        ctx: CommandContext,
        *,
        root_id: str,
        expected_generation: int,
    ) -> JsonObject:
        with self.store.write_tx() as (conn, now):
            now_iso = format_utc(now)
            assert_live_grant(
                conn,
                root_id=root_id,
                principal=ctx.actor,
                role=None,
                action="resume",
                now_iso=now_iso,
            )
            row = conn.execute(
                "SELECT active_branch_id, paused, pause_generation FROM wf_root WHERE root_id = ?",
                (root_id,),
            ).fetchone()
            if row is None:
                raise ResearchWorkflowError(f"Unknown root_id: {root_id}", reason="ERR_NOT_FOUND")
            cur_gen = int(row["pause_generation"])
            if cur_gen != expected_generation:
                raise PausedStaleGenerationError(
                    f"Resume CAS mismatch: expected {expected_generation}, current {cur_gen}"
                )
            new_gen = cur_gen + 1
            cur = conn.execute(
                """
                UPDATE wf_root
                SET paused = 0, pause_generation = ?, updated_at = ?
                WHERE root_id = ? AND pause_generation = ?
                """,
                (new_gen, now_iso, root_id, cur_gen),
            )
            if cur.rowcount != 1:
                raise PausedStaleGenerationError("Resume lost linearization race")
            seq = WorkflowStore.append_event(
                conn,
                root_id=root_id,
                branch_id=row["active_branch_id"],
                run_id=None,
                pause_generation=new_gen,
                lock_digest=None,
                actor=ctx.actor,
                event_type="research.resumed",
                payload={"previous_generation": cur_gen},
                created_at=now_iso,
            )
            return {
                "root_id": root_id,
                "paused": False,
                "pause_generation": new_gen,
                "seq": seq,
            }

    def switch_branch(
        self,
        ctx: CommandContext,
        *,
        root_id: str,
        new_branch_id: str,
        expected_generation: int,
        lock_digest: Sha256,
    ) -> JsonObject:
        """Fence former branch, drain quotas, bump auth_version & generation, leave paused."""
        with self.store.write_tx() as (conn, now):
            now_iso = format_utc(now)
            assert_live_grant(
                conn,
                root_id=root_id,
                principal=ctx.actor,
                role=None,
                action="revise",
                now_iso=now_iso,
            )
            row = conn.execute(
                "SELECT active_branch_id, pause_generation, auth_version "
                "FROM wf_root WHERE root_id = ?",
                (root_id,),
            ).fetchone()
            if row is None:
                raise ResearchWorkflowError(f"Unknown root_id: {root_id}", reason="ERR_NOT_FOUND")
            cur_gen = int(row["pause_generation"])
            cur_auth = int(row["auth_version"])
            if cur_gen != expected_generation:
                raise PausedStaleGenerationError("Branch switch CAS generation mismatch")
            old_branch = row["active_branch_id"]
            if old_branch is not None:
                conn.execute(
                    "UPDATE wf_branch SET state = 'drained', updated_at = ? "
                    "WHERE root_id = ? AND branch_id = ?",
                    (now_iso, root_id, old_branch),
                )
                conn.execute(
                    "UPDATE wf_quota SET state = 'draining' "
                    "WHERE root_id = ? AND branch_id = ? AND state = 'open'",
                    (root_id, old_branch),
                )
            existing_branch = conn.execute(
                "SELECT 1 FROM wf_branch WHERE root_id = ? AND branch_id = ?",
                (root_id, new_branch_id),
            ).fetchone()
            if existing_branch is None:
                conn.execute(
                    """
                    INSERT INTO wf_branch (
                        root_id, branch_id, parent_branch_id, state,
                        lock_digest, created_at, updated_at
                    ) VALUES (?, ?, ?, 'active', ?, ?, ?)
                    """,
                    (root_id, new_branch_id, old_branch, lock_digest, now_iso, now_iso),
                )
            else:
                conn.execute(
                    "UPDATE wf_branch SET state = 'active', lock_digest = ?, updated_at = ? "
                    "WHERE root_id = ? AND branch_id = ?",
                    (lock_digest, now_iso, root_id, new_branch_id),
                )
            new_gen = cur_gen + 1
            new_auth = cur_auth + 1
            invalidate_approvals_for_root(
                conn,
                root_id=root_id,
                auth_version=cur_auth,
                reason="branch_switch",
                now_iso=now_iso,
            )
            conn.execute(
                """
                UPDATE wf_root
                SET active_branch_id = ?, paused = 1, pause_generation = ?,
                    auth_version = ?, updated_at = ?
                WHERE root_id = ? AND pause_generation = ?
                """,
                (new_branch_id, new_gen, new_auth, now_iso, root_id, cur_gen),
            )
            seq = WorkflowStore.append_event(
                conn,
                root_id=root_id,
                branch_id=new_branch_id,
                run_id=None,
                pause_generation=new_gen,
                lock_digest=lock_digest,
                actor=ctx.actor,
                event_type="branch.switched",
                payload={
                    "from_branch": old_branch,
                    "to_branch": new_branch_id,
                    "auth_version": new_auth,
                },
                created_at=now_iso,
            )
            return {
                "root_id": root_id,
                "branch_id": new_branch_id,
                "paused": True,
                "pause_generation": new_gen,
                "auth_version": new_auth,
                "seq": seq,
            }

    async def dispatch(
        self,
        ctx: CommandContext,
        request: Dispatch,
        *,
        approval_subject: ApprovalSubject | None = None,
        authorized_step_id: str | None = None,
        family_id: str | None = None,
        window_id: str | None = None,
    ) -> Observation:
        """Linearized single-TX reservation; submits to DriverAdapter only after commit."""
        guard = request.guard
        plan_digest = digest_value(request.plan)
        expected_req_digest = compute_request_digest(
            request.driver_id,
            request.operation_id,
            plan_digest,
            request.input_digest,
            request.ceiling,
        )
        if request.request_digest != expected_req_digest:
            raise ResearchWorkflowError(
                "Dispatch request_digest mismatch against "
                "H([driver_id, operation_id, H(plan), input_digest, ceiling])",
                reason="ERR_REQUEST_DIGEST_MISMATCH",
            )
        driver = self._drivers.get(request.driver_id)
        if driver is None:
            raise ResearchWorkflowError(
                f"Unknown driver_id: {request.driver_id!r}", reason="ERR_UNKNOWN_DRIVER"
            )

        # Phase 1: atomic BEGIN IMMEDIATE admission & reservation
        with self.store.write_tx() as (conn, now):
            now_iso = format_utc(now)
            root_row = conn.execute(
                """
                SELECT scope_id, mission_id, mission_version, active_branch_id,
                       paused, pause_generation, auth_version
                FROM wf_root WHERE root_id = ?
                """,
                (guard.root_id,),
            ).fetchone()
            if root_row is None:
                raise ResearchWorkflowError(
                    f"Unknown root_id: {guard.root_id}", reason="ERR_NOT_FOUND"
                )
            if int(root_row["paused"]) == 1:
                raise PausedStaleGenerationError(
                    f"Root {guard.root_id!r} is paused (generation={root_row['pause_generation']})"
                )
            if int(root_row["pause_generation"]) != guard.pause_generation:
                raise PausedStaleGenerationError(
                    f"Stale pause_generation: guard={guard.pause_generation}, "
                    f"current={root_row['pause_generation']}"
                )
            if int(root_row["auth_version"]) != guard.auth_version:
                raise PausedStaleGenerationError(
                    f"Stale auth_version: guard={guard.auth_version}, "
                    f"current={root_row['auth_version']}"
                )
            if root_row["active_branch_id"] != guard.branch_id:
                raise PausedStaleGenerationError(
                    f"Inactive branch {guard.branch_id!r}; "
                    f"active is {root_row['active_branch_id']!r}"
                )
            if int(root_row["mission_version"]) != guard.mission_version:
                raise PausedStaleGenerationError("Mission version mismatch")

            if self._check_leases:
                WorkflowStore.assert_lease(
                    conn,
                    lease=guard.lease,
                    scope_id=str(root_row["scope_id"]),
                    expected_task_type=self._expected_task_type,
                    lock_digest=guard.lock_digest,
                    now=now,
                )

            if approval_subject is not None:
                verify_approval(
                    conn,
                    approval_id=guard.approval_id,
                    expected_subject=approval_subject,
                    now_iso=now_iso,
                    require_unconsumed=False,
                )

            ledger = SqliteRootBudgetLedger(conn, actor=ctx.actor, now_iso=now_iso)
            created = ledger.reserve(
                request,
                authorized_step_id=authorized_step_id,
                plan_digest=plan_digest,
                family_id=family_id,
                window_id=window_id,
            )
            if created:
                WorkflowStore.append_event(
                    conn,
                    root_id=guard.root_id,
                    branch_id=guard.branch_id,
                    run_id=guard.lease.run_id,
                    pause_generation=guard.pause_generation,
                    lock_digest=guard.lock_digest,
                    actor=ctx.actor,
                    event_type="operation.dispatched",
                    payload={
                        "operation_id": request.operation_id,
                        "driver_id": request.driver_id,
                        "request_digest": request.request_digest,
                        "ceiling": cast(JsonObject, request.ceiling.as_dict()),
                    },
                    created_at=now_iso,
                )

        # Only the caller that created the intent and committed submits ONCE after commit!
        if not created:
            return await self.reconcile(ctx, request.operation_id)

        obs = await driver.submit(
            request.operation_id,
            request.plan,
            input_digest=request.input_digest,
            ceiling=request.ceiling,
        )
        # Integrate observation in a NEW short transaction
        self._settle_in_tx(ctx, obs)
        return obs

    async def reconcile(self, ctx: CommandContext, operation_id: str) -> Observation:
        with self.store.readonly_tx() as conn:
            row = conn.execute(
                "SELECT driver_id FROM wf_operation WHERE operation_id = ?",
                (operation_id,),
            ).fetchone()
        if row is None:
            raise ResearchWorkflowError(
                f"Unknown operation_id: {operation_id}", reason="ERR_NOT_FOUND"
            )
        driver = self._drivers.get(str(row["driver_id"]))
        if driver is None:
            raise ResearchWorkflowError(
                f"Driver {row['driver_id']!r} not registered", reason="ERR_UNKNOWN_DRIVER"
            )
        obs = await driver.reconcile(operation_id)
        self._settle_in_tx(ctx, obs)
        return obs

    def _settle_in_tx(self, ctx: CommandContext, obs: Observation) -> bool:
        with self.store.write_tx() as (conn, now):
            now_iso = format_utc(now)
            ledger = SqliteRootBudgetLedger(conn, actor=ctx.actor, now_iso=now_iso)
            mutated = ledger.settle(obs)
            if mutated:
                op = conn.execute(
                    "SELECT root_id, branch_id, pause_generation, lock_digest, is_late "
                    "FROM wf_operation WHERE operation_id = ?",
                    (obs.operation_id,),
                ).fetchone()
                if op is not None:
                    WorkflowStore.append_event(
                        conn,
                        root_id=str(op["root_id"]),
                        branch_id=op["branch_id"],
                        run_id=None,
                        pause_generation=int(op["pause_generation"]),
                        lock_digest=op["lock_digest"],
                        actor=ctx.actor,
                        event_type="operation.settled_late"
                        if int(op["is_late"]) == 1
                        else "operation.settled",
                        payload={
                            "operation_id": obs.operation_id,
                            "state": obs.state,
                            "is_late": bool(op["is_late"]),
                            "actual": cast(JsonObject, obs.actual.as_dict())
                            if obs.actual is not None
                            else None,
                            "receipt_digest": obs.receipt_digest,
                        },
                        created_at=now_iso,
                    )
            return mutated

    def replay(
        self,
        ctx: CommandContext,
        root_id: str,
        *,
        through_seq: int | None = None,
    ) -> tuple[JsonObject, ...]:
        """Strict read-only historical replay: mode=ro, query_only=ON, zero side effects."""
        with self.store.readonly_tx() as conn:
            if through_seq is None:
                rows = conn.execute(
                    """
                    SELECT root_id, seq, branch_id, run_id, pause_generation, lock_digest,
                           actor, event_type, payload_json, created_at
                    FROM wf_event
                    WHERE root_id = ?
                    ORDER BY seq ASC
                    """,
                    (root_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT root_id, seq, branch_id, run_id, pause_generation, lock_digest,
                           actor, event_type, payload_json, created_at
                    FROM wf_event
                    WHERE root_id = ? AND seq <= ?
                    ORDER BY seq ASC
                    """,
                    (root_id, through_seq),
                ).fetchall()
        events: list[JsonObject] = []
        for r in rows:
            events.append(
                {
                    "root_id": str(r["root_id"]),
                    "seq": int(r["seq"]),
                    "branch_id": r["branch_id"],
                    "run_id": r["run_id"],
                    "pause_generation": int(r["pause_generation"]),
                    "lock_digest": r["lock_digest"],
                    "actor": str(r["actor"]),
                    "event_type": str(r["event_type"]),
                    "payload": json.loads(str(r["payload_json"])),
                    "created_at": str(r["created_at"]),
                }
            )
        return tuple(events)


def _req_str(payload: JsonObject, key: str) -> str:
    val = payload.get(key)
    if not isinstance(val, str) or not val:
        raise ResearchWorkflowError(f"Expected non-empty string field {key!r}")
    return val


def _req_int(payload: JsonObject, key: str) -> int:
    val = payload.get(key)
    if type(val) is not int:
        raise ResearchWorkflowError(f"Expected integer field {key!r}")
    return val
