"""The complete startup migration. Keep connection setup and schema work off request paths."""

SCHEMA = """
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS tasks (
    task_id TEXT PRIMARY KEY, scope_id TEXT NOT NULL, task_type TEXT NOT NULL,
    status TEXT NOT NULL, active_run_id TEXT, last_event_seq INTEGER NOT NULL DEFAULT 0,
    input_digest TEXT NOT NULL, input_json TEXT NOT NULL, trace_id TEXT NOT NULL,
    created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
    run_id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(task_id),
    attempt INTEGER NOT NULL, status TEXT NOT NULL, lease_owner TEXT, fence INTEGER NOT NULL,
    lease_expires_at TEXT, checkpoint_ref TEXT, error TEXT,
    UNIQUE(task_id, attempt)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_single_active ON runs(task_id)
    WHERE status IN ('queued','running','waiting_input','cancelling');
CREATE INDEX IF NOT EXISTS idx_runs_claim ON runs(status, task_id);
CREATE INDEX IF NOT EXISTS idx_runs_expiry ON runs(lease_expires_at)
    WHERE lease_expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS events (
    task_id TEXT NOT NULL REFERENCES tasks(task_id), seq INTEGER NOT NULL,
    run_id TEXT NOT NULL REFERENCES runs(run_id), dedup_key TEXT, body TEXT NOT NULL,
    operation_digest TEXT,
    PRIMARY KEY(task_id, seq), UNIQUE(task_id, dedup_key)
);
CREATE TABLE IF NOT EXISTS interventions (
    intervention_id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(run_id),
    deadline_at TEXT NOT NULL, status TEXT NOT NULL, body TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_intervention ON interventions(run_id)
    WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_intervention_deadline ON interventions(deadline_at)
    WHERE status = 'pending';
CREATE TABLE IF NOT EXISTS idempotency (
    scope_id TEXT NOT NULL, endpoint TEXT NOT NULL, idempotency_key TEXT NOT NULL,
    body TEXT NOT NULL, operation_digest TEXT NOT NULL, event_body TEXT,
    PRIMARY KEY(scope_id, endpoint, idempotency_key)
);
COMMIT;
"""
