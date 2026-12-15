---
status: archived
---

# ADR 0012 · Lock-decoupled writeback and stateful rollout hooks

**Accepted under the v0.4 RSI and solver platform design, §2.5 and D6.** A remote target can take seconds to apply or verify a change. The journal's unique pending reservations already protect each scope and target. Holding a SQLite writer lock during an adapter call also stalls unrelated task heartbeats and draft writes.

1. TX1 validates the approved intent, TTL, expected digests and ownership of both pending reservations. It commits before invoking the adapter.
2. Outside SQLite, apply the material conditionally against the pre-image and verify the post-image. TX2 conditionally advances the same pending intent to `APPLIED` or records a confirmed `CONFLICT_HELD`. An ambiguous delivery leaves durable evidence for reconciliation.
3. Inspect the target outside the lock. TX3 checks the journal identity, expected state and reservation again. On the matching post-image it advances the accepted revision, persists one release receipt and settles the reservation atomically. A concurrent settler must reuse the recorded outcome.

F6 recovery uses the observed digest. An untouched pre-image with a pending intent settles without a release. A matching post-image finishes the release exactly once. A third digest holds the conflict for human resolution and preserves the external change. The same reservation and conditional-write discipline applies to external revert, with inspection and remote revert outside SQLite and the audit receipt committed afterward. W3B-1 owns the implementation and the slow-adapter concurrency and crash tests.

The optional asynchronous `RolloutAdapter` extends `CommitAdapter` for hosts that need shadow observation, canary traffic, route rollback and state lookup. A shadow report records sample count, divergence, invariant violations and a four-state verdict. Route rollback restores traffic routing. Undoing a material side effect requires the separately authorized external-revert operation. Existing release preview and human approval gates continue to apply.

The optional `StatefulScenario` port resets a candidate-bound session, advances a trajectory, exposes the current observation and scores the episode. A trajectory step identifies the session, turn, timestamp and memory-state digest. A sealed judge keeps its trajectories private and returns aggregate evidence through the existing holdout port. These v0.5 extension points require no rollout service or episode engine in v0.4.
