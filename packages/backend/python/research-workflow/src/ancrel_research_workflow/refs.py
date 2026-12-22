"""RefResolver, composite RefBundles, claim-to-run verification, and reverse invalidation."""

from __future__ import annotations

import re
import sqlite3
import unicodedata
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher

from ancrel_task_runtime.models import Sha256

from .errors import ClaimProvenanceError, ReferenceError_
from .models import (
    AnchorFingerprint,
    BilingualPair,
    CellCoords,
    ClaimBinding,
    RefAnchor,
    RefBundle,
    RefBundleStatus,
    TargetKind,
    canonical_json,
    digest_value,
)
from .ports import Resolution
from .store import WorkflowStore

_WS_RE = re.compile(r"\s+")
CONTEXT_WINDOW = 128


def normalize_quote(text: str) -> str:
    """NFKC -> casefold -> collapse whitespace runs to single ASCII space -> trim."""
    return _WS_RE.sub(" ", unicodedata.normalize("NFKC", text).casefold()).strip()


def _check_no_surrogates(text: str) -> None:
    for ch in text:
        if 0xD800 <= ord(ch) <= 0xDFFF:
            raise ReferenceError_("Unpaired UTF-16 surrogate in projection/quote")


def compute_anchor_digest(anchor_fields: Mapping[str, object]) -> Sha256:
    """anchor_digest = H(RefAnchor without anchor_digest and short_hash)."""
    stripped = {k: v for k, v in anchor_fields.items() if k not in ("anchor_digest", "short_hash")}
    return digest_value(stripped)


@dataclass(frozen=True)
class PeerAlignment:
    pair_id: str
    peer_target_id: str
    peer_revision_id: str
    peer_language: str
    peer_projection_digest: Sha256
    peer_location: tuple[str, str, int, int]
    peer_quote: str


@dataclass(frozen=True)
class ProjectionSnapshot:
    """Immutable local projection supplied by a Kit for ref capture and resolution."""

    scope_id: str
    work_id: str
    target_id: str
    target_kind: TargetKind
    revision_id: str
    artifact_digest: Sha256
    projection_digest: Sha256
    language: str
    # section_id -> block_id -> text (LF line endings)
    sections: Mapping[str, Mapping[str, str]]
    alignments: Mapping[str, PeerAlignment] = None  # type: ignore[assignment]
    cells: Mapping[tuple[str, str], str] = None  # type: ignore[assignment]

    def __post_init__(self) -> None:
        if self.alignments is None:
            object.__setattr__(self, "alignments", {})
        if self.cells is None:
            object.__setattr__(self, "cells", {})

    def section_digest(self, section_id: str) -> Sha256:
        blocks = self.sections.get(section_id)
        if blocks is None:
            raise ReferenceError_(f"Unknown section_id: {section_id!r}")
        return digest_value({k: blocks[k] for k in sorted(blocks)})


class LocalRefResolver:
    """Pure, offline RefResolver operating solely over registered immutable snapshots."""

    def __init__(self, snapshots: Mapping[Sha256, ProjectionSnapshot] | None = None) -> None:
        self._snapshots: dict[Sha256, ProjectionSnapshot] = dict(snapshots or {})

    def register(self, snapshot: ProjectionSnapshot) -> None:
        self._snapshots[snapshot.projection_digest] = snapshot

    def capture(
        self,
        snapshot_digest: Sha256,
        target_id: str,
        location: tuple[str, str, int, int],
        *,
        language: str,
        pair_id: str | None = None,
        display_label: str | None = None,
        cell: CellCoords | None = None,
    ) -> RefAnchor:
        snap = self._snapshots.get(snapshot_digest)
        if snap is None or snap.target_id != target_id:
            raise ReferenceError_(
                f"Snapshot {snapshot_digest} for target {target_id!r} not found",
                reason="ERR_REF_MISSING",
            )
        section_id, block_id, start, end = location
        blocks = snap.sections.get(section_id)
        if blocks is None or block_id not in blocks:
            raise ReferenceError_(f"Block {section_id}/{block_id} not found in snapshot")
        text = blocks[block_id]
        _check_no_surrogates(text)
        if not (0 <= start < end <= len(text)):
            raise ReferenceError_(
                f"Invalid scalar range [{start}, {end}) for block len {len(text)}"
            )
        quote = text[start:end]
        if not quote.strip():
            raise ReferenceError_("Exact quote must contain at least one non-space character")
        if snap.target_kind == "cell" and cell is None:
            raise ReferenceError_("Cell target_kind requires explicit cell coordinates")
        if snap.target_kind != "cell" and cell is not None:
            raise ReferenceError_("Non-cell target_kind cannot carry cell coordinates")

        prefix = text[max(0, start - CONTEXT_WINDOW) : start]
        suffix = text[end : min(len(text), end + CONTEXT_WINDOW)]
        bilingual: BilingualPair | None = None
        if pair_id is not None:
            align = snap.alignments.get(pair_id)
            if align is None:
                raise ReferenceError_(f"Unknown bilingual pair_id: {pair_id!r}")
            if align.peer_language == language:
                raise ReferenceError_(
                    "Bilingual pair peer_language must differ from source language"
                )
            bilingual = BilingualPair(
                pair_id=align.pair_id,
                peer_target_id=align.peer_target_id,
                peer_revision_id=align.peer_revision_id,
                peer_language=align.peer_language,
                peer_projection_digest=align.peer_projection_digest,
                peer_location=align.peer_location,
                peer_quote=align.peer_quote,
            )

        fp = AnchorFingerprint(
            section_digest=snap.section_digest(section_id),
            normalized_quote_digest=digest_value(normalize_quote(quote)),
            prefix=prefix,
            suffix=suffix,
        )
        base: dict[str, object] = {
            "kind": "RefAnchor",
            "scope_id": snap.scope_id,
            "work_id": snap.work_id,
            "display_label": display_label or f"{target_id} {section_id}/{block_id}",
            "target_kind": snap.target_kind,
            "target_id": snap.target_id,
            "revision_id": snap.revision_id,
            "artifact_digest": snap.artifact_digest,
            "projection_digest": snap.projection_digest,
            "location": list(location),
            "cell": cell.model_dump(mode="json") if cell is not None else None,
            "language": language,
            "bilingual_pair": bilingual.model_dump(mode="json") if bilingual is not None else None,
            "exact_quote": quote,
            "fingerprint": fp.model_dump(mode="json"),
        }
        a_digest = compute_anchor_digest(base)
        base["anchor_digest"] = a_digest
        base["short_hash"] = a_digest[:12]
        return RefAnchor.model_validate_json(canonical_json(base))

    def resolve(self, anchor: RefAnchor, *, snapshot_digest: Sha256) -> Resolution:
        """Resolve an anchor against an immutable snapshot without silent auto-rebind."""
        snap = self._snapshots.get(snapshot_digest)
        if snap is None:
            return Resolution(status="missing", candidates=())

        section_id, block_id, start, end = anchor.location
        # Exact match check (identity, artifact, projection, coords, section, span, context, peer)
        blocks = snap.sections.get(section_id)
        if (
            blocks is not None
            and block_id in blocks
            and snap.target_id == anchor.target_id
            and snap.revision_id == anchor.revision_id
            and snap.artifact_digest == anchor.artifact_digest
            and snap.projection_digest == anchor.projection_digest
            and snap.language == anchor.language
        ):
            text = blocks[block_id]
            if (
                0 <= start < end <= len(text)
                and text[start:end] == anchor.exact_quote
                and snap.section_digest(section_id) == anchor.fingerprint.section_digest
                and text[max(0, start - CONTEXT_WINDOW) : start] == anchor.fingerprint.prefix
                and text[end : min(len(text), end + CONTEXT_WINDOW)] == anchor.fingerprint.suffix
                and _peer_matches(anchor, snap)
            ):
                return Resolution(status="exact", candidates=(anchor,))

        if blocks is None:
            return Resolution(status="missing", candidates=())

        # Fallback 1: exact quote relocation within the same section
        exact_hits: list[tuple[str, int, int]] = []
        for bid in sorted(blocks):
            btext = blocks[bid]
            pos = 0
            while True:
                idx = btext.find(anchor.exact_quote, pos)
                if idx == -1:
                    break
                exact_hits.append((bid, idx, idx + len(anchor.exact_quote)))
                pos = idx + 1
        if len(exact_hits) == 1:
            bid, s, e = exact_hits[0]
            cand = self._candidate_anchor(snap, anchor, (section_id, bid, s, e))
            return Resolution(status="stale", candidates=(cand,))
        if len(exact_hits) > 1:
            cands = tuple(
                self._candidate_anchor(snap, anchor, (section_id, bid, s, e))
                for bid, s, e in exact_hits
            )
            return Resolution(status="ambiguous", candidates=cands)

        # Fallback 2: normalized quote match within the same section
        norm_target = normalize_quote(anchor.exact_quote)
        norm_hits: list[tuple[str, int, int]] = []
        for bid in sorted(blocks):
            btext = blocks[bid]
            if normalize_quote(btext).find(norm_target) != -1:
                # Best span estimate: locate start of matching normalized window
                span = _find_normalized_span(btext, norm_target)
                if span is not None:
                    norm_hits.append((bid, span[0], span[1]))
        if len(norm_hits) == 1:
            bid, s, e = norm_hits[0]
            cand = self._candidate_anchor(snap, anchor, (section_id, bid, s, e))
            return Resolution(status="stale", candidates=(cand,))
        if len(norm_hits) > 1:
            cands = tuple(
                self._candidate_anchor(snap, anchor, (section_id, bid, s, e))
                for bid, s, e in norm_hits
            )
            return Resolution(status="ambiguous", candidates=cands)

        # Fallback 3: fuzzy similarity suggestion within section (report ambiguous on tie)
        scored: list[tuple[float, str, int, int]] = []
        for bid in sorted(blocks):
            btext = blocks[bid]
            ratio = SequenceMatcher(None, norm_target, normalize_quote(btext)).ratio()
            if ratio >= 0.45 and btext.strip():
                scored.append((ratio, bid, 0, len(btext)))
        if not scored:
            return Resolution(status="missing", candidates=())
        scored.sort(key=lambda x: (-x[0], x[1]))
        if len(scored) > 1 and abs(scored[0][0] - scored[1][0]) < 1e-6:
            cands = tuple(
                self._candidate_anchor(snap, anchor, (section_id, b, s, e))
                for _, b, s, e in scored[:2]
            )
            return Resolution(status="ambiguous", candidates=cands)
        _, best_bid, s, e = scored[0]
        return Resolution(
            status="stale",
            candidates=(self._candidate_anchor(snap, anchor, (section_id, best_bid, s, e)),),
        )

    def _candidate_anchor(
        self,
        snap: ProjectionSnapshot,
        original: RefAnchor,
        new_loc: tuple[str, str, int, int],
    ) -> RefAnchor:
        section_id, block_id, start, end = new_loc
        text = snap.sections[section_id][block_id]
        quote = text[start:end]
        fp = AnchorFingerprint(
            section_digest=snap.section_digest(section_id),
            normalized_quote_digest=digest_value(normalize_quote(quote)),
            prefix=text[max(0, start - CONTEXT_WINDOW) : start],
            suffix=text[end : min(len(text), end + CONTEXT_WINDOW)],
        )
        base: dict[str, object] = {
            "kind": "RefAnchor",
            "scope_id": snap.scope_id,
            "work_id": snap.work_id,
            "display_label": original.display_label,
            "target_kind": snap.target_kind,
            "target_id": snap.target_id,
            "revision_id": snap.revision_id,
            "artifact_digest": snap.artifact_digest,
            "projection_digest": snap.projection_digest,
            "location": list(new_loc),
            "cell": original.cell.model_dump(mode="json") if original.cell is not None else None,
            "language": snap.language,
            "bilingual_pair": (
                original.bilingual_pair.model_dump(mode="json")
                if original.bilingual_pair is not None
                else None
            ),
            "exact_quote": quote,
            "fingerprint": fp.model_dump(mode="json"),
        }
        a_digest = compute_anchor_digest(base)
        base["anchor_digest"] = a_digest
        base["short_hash"] = a_digest[:12]
        return RefAnchor.model_validate_json(canonical_json(base))


def _peer_matches(anchor: RefAnchor, snap: ProjectionSnapshot) -> bool:
    if anchor.bilingual_pair is None:
        return True
    align = snap.alignments.get(anchor.bilingual_pair.pair_id)
    if align is None:
        return False
    return (
        align.peer_target_id == anchor.bilingual_pair.peer_target_id
        and align.peer_revision_id == anchor.bilingual_pair.peer_revision_id
        and align.peer_language == anchor.bilingual_pair.peer_language
        and align.peer_projection_digest == anchor.bilingual_pair.peer_projection_digest
        and align.peer_location == anchor.bilingual_pair.peer_location
        and align.peer_quote == anchor.bilingual_pair.peer_quote
    )


def _find_normalized_span(text: str, norm_target: str) -> tuple[int, int] | None:
    stripped = text.strip()
    if not stripped:
        return None
    if normalize_quote(stripped) == norm_target:
        start = text.find(stripped)
        return start, start + len(stripped)
    # Linear scan fallback for substring containing normalized match
    n = len(norm_target)
    if n == 0 or len(text) == 0:
        return None
    for i in range(len(text)):
        if text[i].isspace():
            continue
        end = min(len(text), i + n * 2 + 8)
        for j in range(i + 1, end + 1):
            if normalize_quote(text[i:j]) == norm_target:
                return i, j
    return None


def build_bundle(
    *,
    scope_id: str,
    work_id: str,
    branch_id: str,
    bundle_id: str,
    anchors: Sequence[RefAnchor],
    revision_comment: str,
    author: str,
    updated_at: str,
    version: int = 1,
    previous_digest: Sha256 | None = None,
    status: RefBundleStatus = "open",
) -> RefBundle:
    """Create a RefBundle deduplicating anchors by full anchor_digest while preserving order."""
    if not revision_comment.strip():
        raise ReferenceError_("RefBundle requires a non-blank revision_comment")
    seen: set[str] = set()
    deduped: list[RefAnchor] = []
    for a in anchors:
        if a.scope_id != scope_id or a.work_id != work_id:
            raise ReferenceError_("All anchors in a RefBundle must share scope_id and work_id")
        if a.anchor_digest in seen:
            continue
        seen.add(a.anchor_digest)
        deduped.append(a)
    if not deduped:
        raise ReferenceError_("RefBundle requires at least one anchor")
    return RefBundle(
        kind="RefBundle",
        scope_id=scope_id,
        work_id=work_id,
        branch_id=branch_id,
        bundle_id=bundle_id,
        version=version,
        previous_digest=previous_digest,
        anchors=tuple(deduped),
        revision_comment=revision_comment,
        author=author,
        status=status,
        updated_at=updated_at,
    )


def verify_claim_binding(
    binding: ClaimBinding,
    settled: Mapping[str, object],
    *,
    outer_artifact_digest: Sha256 | None = None,
    outer_locator: str | None = None,
) -> None:
    """Verify ClaimBinding against settled output. Same value on different run fails."""
    required_exact = (
        "run_id",
        "operation_id",
        "lock_digest",
        "result_digest",
        "sample_digest",
        "eval_digest",
        "slice_id",
        "model_digest",
        "config_digest",
        "baseline_digest",
        "metric",
        "value_decimal",
        "unit",
        "denominator",
        "aggregation",
        "artifact_digest",
        "locator",
    )
    mismatched: list[str] = []
    for field in required_exact:
        expected_val = getattr(binding, field)
        actual_val = settled.get(field)
        if actual_val != expected_val:
            mismatched.append(field)
    if outer_artifact_digest is not None and binding.artifact_digest != outer_artifact_digest:
        mismatched.append("outer_artifact_digest")
    if outer_locator is not None and binding.locator != outer_locator:
        mismatched.append("outer_locator")
    if mismatched:
        raise ClaimProvenanceError(
            f"Claim provenance mismatch on fields: {mismatched} (claim={binding.claim_id})"
        )


def persist_bundle(
    conn: sqlite3.Connection,
    bundle: RefBundle,
    *,
    now_iso: str,
) -> Sha256:
    """Persist RefBundle revision with CAS on (version, previous_digest) and dependencies."""
    b_digest = digest_value(bundle)
    prev = conn.execute(
        """
        SELECT version, digest FROM wf_bundle
        WHERE scope_id = ? AND bundle_id = ?
        ORDER BY version DESC LIMIT 1
        """,
        (bundle.scope_id, bundle.bundle_id),
    ).fetchone()
    if prev is None:
        if bundle.version != 1 or bundle.previous_digest is not None:
            raise ReferenceError_("New RefBundle must start at version=1 with previous_digest=null")
    else:
        if bundle.version != int(prev["version"]) + 1 or bundle.previous_digest != prev["digest"]:
            raise ReferenceError_(
                f"RefBundle CAS conflict for {bundle.bundle_id!r}: expected version "
                f"{int(prev['version']) + 1} with previous_digest={prev['digest']}"
            )
    conn.execute(
        """
        INSERT INTO wf_bundle (
            scope_id, bundle_id, version, digest, previous_digest, status, body_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            bundle.scope_id,
            bundle.bundle_id,
            bundle.version,
            b_digest,
            bundle.previous_digest,
            bundle.status,
            canonical_json(bundle.model_dump(mode="json", exclude_unset=True)),
            now_iso,
        ),
    )
    for anchor in bundle.anchors:
        WorkflowStore.add_dependency(
            conn,
            scope_id=bundle.scope_id,
            upstream_digest=anchor.artifact_digest,
            downstream_digest=anchor.anchor_digest,
        )
        WorkflowStore.add_dependency(
            conn,
            scope_id=bundle.scope_id,
            upstream_digest=anchor.anchor_digest,
            downstream_digest=b_digest,
        )
    return b_digest


def advance_head_and_invalidate(
    conn: sqlite3.Connection,
    *,
    scope_id: str,
    work_id: str,
    target_id: str,
    expected_revision: int,
    new_digest: Sha256,
    reason: str,
    now_iso: str,
) -> list[str]:
    """CAS head update and reverse-dependency invalidation in the caller's writer transaction."""
    row = conn.execute(
        """
        SELECT revision, digest FROM wf_head
        WHERE scope_id = ? AND work_id = ? AND target_id = ?
        """,
        (scope_id, work_id, target_id),
    ).fetchone()
    if row is None:
        if expected_revision != 0:
            raise ReferenceError_(
                f"Head {target_id!r} missing for expected_revision={expected_revision}"
            )
        conn.execute(
            """
            INSERT INTO wf_head (scope_id, work_id, target_id, revision, digest, updated_at)
            VALUES (?, ?, ?, 1, ?, ?)
            """,
            (scope_id, work_id, target_id, new_digest, now_iso),
        )
        return []

    old_digest = str(row["digest"])
    if int(row["revision"]) != expected_revision:
        raise ReferenceError_(
            f"Head revision CAS mismatch for {target_id!r}: "
            f"expected {expected_revision}, got {row['revision']}"
        )
    conn.execute(
        """
        UPDATE wf_head SET revision = ?, digest = ?, updated_at = ?
        WHERE scope_id = ? AND work_id = ? AND target_id = ? AND revision = ?
        """,
        (
            expected_revision + 1,
            new_digest,
            now_iso,
            scope_id,
            work_id,
            target_id,
            expected_revision,
        ),
    )
    if old_digest == new_digest:
        return []

    affected = WorkflowStore.affected_descendants(conn, scope_id=scope_id, seed_digest=old_digest)
    for d in affected:
        conn.execute(
            """
            INSERT OR IGNORE INTO wf_invalidation (
                scope_id, digest, cause_digest, reason, created_at
            ) VALUES (?, ?, ?, ?, ?)
            """,
            (scope_id, d, old_digest, reason, now_iso),
        )
        conn.execute(
            """
            UPDATE wf_bundle SET status = 'stale', updated_at = ?
            WHERE scope_id = ? AND digest = ? AND status != 'stale'
            """,
            (now_iso, scope_id, d),
        )
    return affected
