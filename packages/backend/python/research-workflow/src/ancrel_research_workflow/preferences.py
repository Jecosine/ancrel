"""Scoped preference memory, don't->do distillation, conflict suppression, and §3E isolation."""

from __future__ import annotations

import re
import sqlite3
from collections.abc import Mapping, Sequence

from ancrel_task_runtime.models import Sha256

from .errors import PreferenceError
from .lineage import admit_for_pack
from .models import (
    DiscoveryNote,
    InterventionSignal,
    PreferenceRule,
    ResearchQuestion,
    ScopeSelector,
    Study,
    canonical_json,
    digest_value,
)
from .ports import Route
from .store import WorkflowStore

_DONT_PREFIX_RE = re.compile(r"^\s*(?:don['’]t|do\s+not|never|avoid)\s+", re.IGNORECASE)


def distill_dont_to_do(text: str) -> str:
    """Deterministic proposal-only rewrite from a negative 'don't' signal into a 'do' statement."""
    cleaned = _DONT_PREFIX_RE.sub("", text).strip().rstrip(".")
    if not cleaned:
        return "Follow the reviewed policy requirement."
    return f"Prefer to avoid: {cleaned}; state the evidence-backed alternative explicitly."


class ScopedPreferenceRouter:
    """Pure PreferenceRouter with exact conjunctive scopes, conflicts, and §3E lineage."""

    def __init__(
        self,
        *,
        signal_origins: Mapping[str, Sequence[DiscoveryNote] | None] | None = None,
        explicit_grants: frozenset[Sha256] = frozenset(),
        target_study: Study | None = None,
        target_rq: ResearchQuestion | None = None,
        allow_global_without_work: bool = True,
    ) -> None:
        self._signal_origins: dict[str, Sequence[DiscoveryNote] | None] = dict(signal_origins or {})
        self._explicit_grants = explicit_grants
        self._target_study = target_study
        self._target_rq = target_rq
        self._allow_global_without_work = allow_global_without_work

    def propose(
        self,
        signals: Sequence[InterventionSignal],
        *,
        scopes: tuple[ScopeSelector, ...],
        now_iso: str = "2026-12-22T00:00:00.000000Z",
    ) -> tuple[PreferenceRule, ...]:
        """Convert raw InterventionSignals into draft (unactivated) PreferenceRule proposals."""
        if not scopes:
            raise PreferenceError("At least one ScopeSelector is required")
        proposals: list[PreferenceRule] = []
        for sig in signals:
            proposals.append(
                PreferenceRule(
                    kind="PreferenceRule",
                    scope_id=sig.scope_id,
                    rule_id=f"rule.{sig.signal_id}",
                    version=1,
                    previous_digest=None,
                    polarity="do",
                    rule_statement=distill_dont_to_do(sig.content),
                    rationale=f"Proposed from {sig.signal_type} signal {sig.signal_id}",
                    derived_from_signals=(sig.signal_id,),
                    scopes=scopes,
                    status="draft",
                    conflicts_with=(),
                    approved_by=None,
                    updated_at=now_iso,
                )
            )
        return tuple(proposals)

    def route(
        self,
        rules: Sequence[PreferenceRule],
        *,
        context: Mapping[str, str],
    ) -> Route:
        """Filter active rules with §3E admission, exact scopes, and symmetric conflict block."""
        candidates: list[PreferenceRule] = []
        blocked: set[str] = set()

        for rule in rules:
            # Ignore non-active states completely (never apply draft/paused/retired)
            if rule.status != "active":
                blocked.add(rule.rule_id)
                continue

            # Reject self-conflicts
            if rule.rule_id in rule.conflicts_with:
                raise PreferenceError(f"PreferenceRule {rule.rule_id!r} declares a self-conflict")

            # Enforce outer scope_id if supplied in context
            ctx_scope = context.get("scope_id")
            if ctx_scope is not None and rule.scope_id != ctx_scope:
                blocked.add(rule.rule_id)
                continue

            # §3E pack admission check BEFORE selector matching/ranking/conflict checks
            if self._target_study is not None and self._target_rq is not None:
                rule_digest = digest_value(rule)
                origins_list: list[DiscoveryNote] = []
                unknown_lineage = False
                for sid in rule.derived_from_signals:
                    if sid not in self._signal_origins:
                        unknown_lineage = True
                        break
                    sig_origins = self._signal_origins[sid]
                    if sig_origins is None:
                        unknown_lineage = True
                        break
                    origins_list.extend(sig_origins)
                if unknown_lineage or not admit_for_pack(
                    target_study=self._target_study,
                    target_rq=self._target_rq,
                    item_digest=rule_digest,
                    item_is_note=False,
                    origins=None if unknown_lineage else origins_list,
                    explicit_grants=self._explicit_grants,
                ):
                    blocked.add(rule.rule_id)
                    continue

            # Check conjunctive ScopeSelectors (one exact value per dimension)
            if not _selectors_match(
                rule.scopes, context, allow_global=self._allow_global_without_work
            ):
                blocked.add(rule.rule_id)
                continue

            candidates.append(rule)

        # Symmetric conflict detection among applicable active rules (never pick by recency!)
        by_id = {r.rule_id: r for r in candidates}
        conflicted: set[str] = set()
        for r in candidates:
            for other_id in r.conflicts_with:
                if other_id in by_id:
                    conflicted.add(r.rule_id)
                    conflicted.add(other_id)
        blocked.update(conflicted)

        applied = [r for r in candidates if r.rule_id not in conflicted]
        applied.sort(key=lambda r: (-len(r.scopes), r.rule_id, r.version))

        snap = digest_value(
            {
                "applied_digests": [digest_value(r) for r in applied],
                "blocked_ids": sorted(blocked),
                "context": {k: context[k] for k in sorted(context)},
                "grants": sorted(self._explicit_grants),
            }
        )
        return Route(
            applied=tuple(applied),
            blocked_ids=tuple(sorted(blocked)),
            snapshot_digest=snap,
        )


def _selectors_match(
    selectors: Sequence[ScopeSelector],
    context: Mapping[str, str],
    *,
    allow_global: bool,
) -> bool:
    if not allow_global and not any(s.dimension == "work" for s in selectors):
        return False
    for sel in selectors:
        actual = context.get(sel.dimension)
        if actual is None or actual != sel.value:
            return False
    return True


def record_intervention_signal(
    conn: sqlite3.Connection,
    signal: InterventionSignal,
    *,
    now_iso: str,
) -> Sha256:
    sig_digest = digest_value(signal)
    conn.execute(
        """
        INSERT OR IGNORE INTO wf_intervention_signal (
            signal_id, scope_id, work_id, branch_id, source_digest,
            bundle_digest, body_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            signal.signal_id,
            signal.scope_id,
            signal.work_id,
            signal.branch_id,
            signal.source_digest,
            signal.bundle_digest,
            canonical_json(signal.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    WorkflowStore.add_dependency(
        conn,
        scope_id=signal.scope_id,
        upstream_digest=signal.source_digest,
        downstream_digest=sig_digest,
    )
    if signal.bundle_digest is not None:
        WorkflowStore.add_dependency(
            conn,
            scope_id=signal.scope_id,
            upstream_digest=signal.bundle_digest,
            downstream_digest=sig_digest,
        )
    return sig_digest


def persist_rule(
    conn: sqlite3.Connection,
    rule: PreferenceRule,
    *,
    now_iso: str,
) -> Sha256:
    """Persist an immutable PreferenceRule revision with CAS and retired-is-terminal check."""
    if rule.rule_id in rule.conflicts_with:
        raise PreferenceError(f"Rule {rule.rule_id!r} cannot conflict with itself")
    prev = conn.execute(
        """
        SELECT version, digest, status FROM wf_preference_rule
        WHERE scope_id = ? AND rule_id = ?
        ORDER BY version DESC LIMIT 1
        """,
        (rule.scope_id, rule.rule_id),
    ).fetchone()
    if prev is None:
        if rule.version != 1 or rule.previous_digest is not None:
            raise PreferenceError(
                "New PreferenceRule must start at version=1 with previous_digest=null"
            )
    else:
        if prev["status"] == "retired":
            raise PreferenceError(
                f"Retired rule {rule.rule_id!r} is terminal and cannot be revised"
            )
        if rule.version != int(prev["version"]) + 1 or rule.previous_digest != prev["digest"]:
            raise PreferenceError(
                f"PreferenceRule CAS conflict for {rule.rule_id!r}: "
                f"expected v{int(prev['version']) + 1}"
            )
    r_digest = digest_value(rule)
    conn.execute(
        """
        INSERT INTO wf_preference_rule (
            scope_id, rule_id, version, digest, status, body_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            rule.scope_id,
            rule.rule_id,
            rule.version,
            r_digest,
            rule.status,
            canonical_json(rule.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    return r_digest


def activate_rule(
    conn: sqlite3.Connection,
    *,
    scope_id: str,
    rule_id: str,
    expected_version: int,
    approved_by: str,
    now_iso: str,
) -> PreferenceRule:
    """Explicit human activation draft/paused -> active creating version+1 with previous_digest."""
    row = conn.execute(
        """
        SELECT version, digest, status, body_json FROM wf_preference_rule
        WHERE scope_id = ? AND rule_id = ?
        ORDER BY version DESC LIMIT 1
        """,
        (scope_id, rule_id),
    ).fetchone()
    if row is None:
        raise PreferenceError(f"PreferenceRule {rule_id!r} not found")
    if row["status"] == "retired":
        raise PreferenceError(f"Retired rule {rule_id!r} cannot be reactivated")
    if int(row["version"]) != expected_version:
        raise PreferenceError(f"Expected version {expected_version}, got {row['version']}")
    prev_rule = PreferenceRule.model_validate_json(str(row["body_json"]))
    next_rule = prev_rule.model_copy(
        update={
            "version": expected_version + 1,
            "previous_digest": str(row["digest"]),
            "status": "active",
            "approved_by": approved_by,
            "updated_at": now_iso,
        }
    )
    persist_rule(conn, next_rule, now_iso=now_iso)
    return next_rule
