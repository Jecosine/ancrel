# @ancrel/client-core

Wave 1b adds a framework-independent HTTP and incremental SSE client for Node 22, browsers and workers. The transport accepts injected fetch and cancellation signals. Applications adapt transport events to their view models. See the [Wave 1b contract](../../../docs/plans/wave1-frontend-execution-plan.md).

## 0.3.0 candidate

Import `projectPoint`, `unprojectPoint` and `validateSnapshotLinks` from
`@ancrel/client-core/snapshots`. Register the four JSON files under
`@ancrel/client-core/schemas/` together with a Draft 2020-12 validator and
date and date-time format checks before validating links. The host rejects duplicate JSON
keys, hashes original bytes and applies EXIF normalization once. This optional
entry has no runtime dependencies and leaves the HTTP and SSE exports unchanged.

Use `unconfirmedEvidenceIds(snapshot)` after validation to locate boxes, pairs
and observations awaiting human review. A valid draft can still contain these
records. Check the provider's `SnapshotStatus` before relying on a pinned version.
