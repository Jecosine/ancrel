---
status: archived
---

# ADR 0008 · Single-Node Durable Profile and HA gate

**Accepted under the v0.3 backend and RSI template design, D3.** The v0.3 deployment profile uses one host, SQLite WAL and a local artifact volume. Each claim advances a fence. A worker must present its current lease when committing state, events and a receipt in the same transaction. In-process notifications wake readers, which recover missed events from the persistent log.

The release preview binds the expected target and candidate digests. Conditional writeback records its intent before replacing the target. Recovery compares the observed digest with the journal and holds a third-party edit for review.

The host and its disk form one failure domain. Multi-node HA requires a later profile with evidence of two-worker failover, database failover, object-store reconciliation and reproducible p95/p99 measurements. The native export links those measurements to the measured commit and environment.
