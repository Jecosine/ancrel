"""Private versioned wf_* DDL for tasks.sqlite3 (leaves task-runtime and user_version intact)."""

from __future__ import annotations

import sqlite3

WF_SCHEMA_VERSION = 1

WF_SCHEMA_DDL: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS wf_schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_root (
        root_id TEXT PRIMARY KEY,
        scope_id TEXT NOT NULL,
        mission_id TEXT NOT NULL,
        mission_version INTEGER NOT NULL,
        active_branch_id TEXT,
        paused INTEGER NOT NULL DEFAULT 0 CHECK (paused IN (0, 1)),
        pause_generation INTEGER NOT NULL DEFAULT 1,
        auth_version INTEGER NOT NULL DEFAULT 1,
        next_seq INTEGER NOT NULL DEFAULT 1,
        admissions_frozen INTEGER NOT NULL DEFAULT 0 CHECK (admissions_frozen IN (0, 1)),
        policy_digest TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_branch (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        branch_id TEXT NOT NULL,
        parent_branch_id TEXT,
        state TEXT NOT NULL CHECK (
            state IN ('active', 'inactive', 'paused', 'drained', 'archived')
        ),
        lock_digest TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (root_id, branch_id)
    ) STRICT
    """,
    """
    CREATE UNIQUE INDEX IF NOT EXISTS idx_wf_branch_single_active
        ON wf_branch(root_id) WHERE state = 'active'
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_grant (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        principal TEXT NOT NULL,
        role TEXT NOT NULL,
        action TEXT NOT NULL,
        expires_at TEXT,
        revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1)),
        granted_at TEXT NOT NULL,
        PRIMARY KEY (root_id, principal, role, action)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_approval (
        approval_id TEXT PRIMARY KEY,
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        branch_id TEXT NOT NULL,
        action TEXT NOT NULL,
        actor TEXT NOT NULL,
        role TEXT NOT NULL,
        grantee TEXT NOT NULL,
        auth_version INTEGER NOT NULL,
        subject_digest TEXT NOT NULL,
        semantic_digest TEXT NOT NULL,
        subject_json TEXT NOT NULL,
        receipt_json TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        issued_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_approval_invalidation (
        approval_id TEXT PRIMARY KEY REFERENCES wf_approval(approval_id),
        cause_digest TEXT,
        reason TEXT NOT NULL,
        invalidated_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_approval_consumption (
        approval_id TEXT PRIMARY KEY REFERENCES wf_approval(approval_id),
        consumer_id TEXT NOT NULL,
        consumed_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_run_pin (
        run_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        manifest_digest TEXT NOT NULL,
        lock_digest TEXT NOT NULL,
        pinned_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_snapshot (
        digest TEXT PRIMARY KEY,
        scope_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        body_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_record (
        scope_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        digest TEXT NOT NULL REFERENCES wf_snapshot(digest),
        parent_digest TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, kind, record_id, version)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_balance (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        unit TEXT NOT NULL,
        cap INTEGER NOT NULL CHECK (cap >= 0),
        spent INTEGER NOT NULL CHECK (spent >= 0),
        held INTEGER NOT NULL CHECK (held >= 0),
        CHECK (spent <= cap AND held <= cap - spent),
        PRIMARY KEY (root_id, unit)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_family_balance (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        family_id TEXT NOT NULL,
        window_id TEXT NOT NULL,
        unit TEXT NOT NULL,
        cap INTEGER NOT NULL CHECK (cap >= 0),
        spent INTEGER NOT NULL CHECK (spent >= 0),
        held INTEGER NOT NULL CHECK (held >= 0),
        CHECK (spent <= cap AND held <= cap - spent),
        PRIMARY KEY (root_id, family_id, window_id, unit)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_quota (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        quota_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        plan_digest TEXT NOT NULL,
        approval_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('open', 'draining', 'closed')),
        created_at TEXT NOT NULL,
        closed_at TEXT,
        PRIMARY KEY (root_id, quota_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_quota_balance (
        root_id TEXT NOT NULL,
        quota_id TEXT NOT NULL,
        unit TEXT NOT NULL,
        cap INTEGER NOT NULL CHECK (cap >= 0),
        spent INTEGER NOT NULL CHECK (spent >= 0),
        held INTEGER NOT NULL CHECK (held >= 0),
        CHECK (spent <= cap AND held <= cap - spent),
        PRIMARY KEY (root_id, quota_id, unit),
        FOREIGN KEY (root_id, quota_id) REFERENCES wf_quota(root_id, quota_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_operation (
        operation_id TEXT PRIMARY KEY,
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        branch_id TEXT NOT NULL,
        quota_id TEXT,
        driver_id TEXT NOT NULL,
        plan_digest TEXT NOT NULL,
        authorized_step_id TEXT NOT NULL,
        input_digest TEXT NOT NULL,
        request_digest TEXT NOT NULL,
        approval_id TEXT NOT NULL,
        lock_digest TEXT NOT NULL,
        pause_generation INTEGER NOT NULL,
        auth_version INTEGER NOT NULL,
        family_id TEXT,
        window_id TEXT,
        external_id TEXT,
        state TEXT NOT NULL CHECK (
            state IN (
                'reserved', 'running', 'unknown', 'completed',
                'failed', 'cancelled', 'never_sent', 'quarantined'
            )
        ),
        is_late INTEGER NOT NULL DEFAULT 0 CHECK (is_late IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (root_id, plan_digest, authorized_step_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_reservation (
        operation_id TEXT NOT NULL REFERENCES wf_operation(operation_id),
        unit TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount >= 0),
        PRIMARY KEY (operation_id, unit)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_settlement (
        operation_id TEXT PRIMARY KEY REFERENCES wf_operation(operation_id),
        request_digest TEXT NOT NULL,
        receipt_digest TEXT NOT NULL,
        terminal_state TEXT NOT NULL CHECK (
            terminal_state IN ('completed', 'failed', 'cancelled', 'never_sent')
        ),
        actual_json TEXT NOT NULL,
        result_digest TEXT,
        external_id TEXT,
        settled_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_incident (
        incident_id TEXT PRIMARY KEY,
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        operation_id TEXT,
        kind TEXT NOT NULL,
        details_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_command (
        scope_id TEXT NOT NULL,
        verb TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        actor TEXT NOT NULL,
        request_digest TEXT NOT NULL,
        response_json TEXT NOT NULL,
        event_seq INTEGER,
        created_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, verb, idempotency_key)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_event (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        seq INTEGER NOT NULL,
        branch_id TEXT,
        run_id TEXT,
        pause_generation INTEGER NOT NULL,
        lock_digest TEXT,
        actor TEXT NOT NULL,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (root_id, seq)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_head (
        scope_id TEXT NOT NULL,
        work_id TEXT NOT NULL,
        target_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        digest TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, work_id, target_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_dependency (
        scope_id TEXT NOT NULL,
        upstream_digest TEXT NOT NULL,
        downstream_digest TEXT NOT NULL,
        PRIMARY KEY (scope_id, upstream_digest, downstream_digest)
    ) STRICT
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_wf_dependency_upstream
        ON wf_dependency(scope_id, upstream_digest)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_wf_dependency_downstream
        ON wf_dependency(scope_id, downstream_digest)
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_invalidation (
        scope_id TEXT NOT NULL,
        digest TEXT NOT NULL,
        cause_digest TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, digest, cause_digest)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_study (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        study_id TEXT NOT NULL,
        work_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        digest TEXT NOT NULL,
        origin_note_id TEXT,
        body_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (root_id, study_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_rq (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        study_id TEXT NOT NULL,
        rq_id TEXT NOT NULL,
        parent_rq_id TEXT,
        branch_id TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        trunk_binding TEXT NOT NULL,
        digest TEXT NOT NULL,
        body_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (root_id, rq_id),
        FOREIGN KEY (root_id, study_id) REFERENCES wf_study(root_id, study_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_note (
        root_id TEXT NOT NULL REFERENCES wf_root(root_id),
        study_id TEXT NOT NULL,
        note_id TEXT NOT NULL,
        origin_rq_id TEXT NOT NULL,
        origin_branch_id TEXT NOT NULL,
        relation TEXT NOT NULL,
        horizon TEXT NOT NULL,
        visibility_bucket TEXT NOT NULL,
        digest TEXT NOT NULL,
        body_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (root_id, note_id),
        FOREIGN KEY (root_id, study_id) REFERENCES wf_study(root_id, study_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_promotion (
        scope_id TEXT NOT NULL,
        origin_note_id TEXT NOT NULL,
        destination_study_id TEXT NOT NULL UNIQUE,
        origin_study_id TEXT NOT NULL,
        origin_rq_id TEXT NOT NULL,
        source_digest TEXT NOT NULL,
        destination_digest TEXT NOT NULL,
        receipt_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, origin_note_id)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_intake (
        intake_key TEXT PRIMARY KEY,
        scope_id TEXT NOT NULL,
        request_digest TEXT NOT NULL,
        proposal_id TEXT NOT NULL,
        target_task_id TEXT NOT NULL,
        receipt_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_bundle (
        scope_id TEXT NOT NULL,
        bundle_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        digest TEXT NOT NULL,
        previous_digest TEXT,
        status TEXT NOT NULL CHECK (status IN ('open', 'sent', 'resolved', 'stale')),
        body_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, bundle_id, version)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_intervention_signal (
        signal_id TEXT PRIMARY KEY,
        scope_id TEXT NOT NULL,
        work_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        source_digest TEXT NOT NULL,
        bundle_digest TEXT,
        body_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_preference_rule (
        scope_id TEXT NOT NULL,
        rule_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        digest TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'paused', 'retired')),
        body_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (scope_id, rule_id, version)
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_reference_grant (
        grant_id TEXT PRIMARY KEY,
        scope_id TEXT NOT NULL,
        destination_study_id TEXT NOT NULL,
        destination_rq_id TEXT NOT NULL,
        purpose TEXT NOT NULL,
        item_digest TEXT NOT NULL,
        allowed_origin_digests_json TEXT NOT NULL,
        granted_by TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1))
    ) STRICT
    """,
    """
    CREATE TABLE IF NOT EXISTS wf_artifact (
        digest TEXT PRIMARY KEY,
        media_type TEXT NOT NULL,
        content BLOB NOT NULL,
        created_at TEXT NOT NULL
    ) STRICT
    """,
)


def migrate_workflow_schema(conn: sqlite3.Connection, applied_at: str) -> None:
    """Apply private wf_* migrations in one IMMEDIATE transaction. Leaves user_version untouched."""
    conn.execute("BEGIN IMMEDIATE")
    try:
        for ddl in WF_SCHEMA_DDL:
            conn.execute(ddl)
        row = conn.execute(
            "SELECT version FROM wf_schema_migrations WHERE version = ?",
            (WF_SCHEMA_VERSION,),
        ).fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO wf_schema_migrations (version, applied_at) VALUES (?, ?)",
                (WF_SCHEMA_VERSION, applied_at),
            )
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise
