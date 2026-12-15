---
status: archived
---

# ADR 0010 · Evolution engine and model provider boundary

**Accepted under the v0.4 RSI and solver platform design, D1, D4 and D5.** The standalone `be.rsi-evolution` library depends directly on `be.rsi-kernel` and uses the fenced task runtime through that dependency. Prompt Studio consumes the evolution library. The engine can create drafts, evaluate candidates and checkpoint a budget ledger. The kernel retains authority over frozen previews, human approval and writeback.

The Draft 2020-12 contract in `schemas/rsi-evolution.v1.json` freezes the six budget dimensions, candidate lineage, directional objectives, archive snapshots, experiments and four-arm comparisons. Each arm has the same ceilings and freezes one development winner. The sealed evaluator returns aggregate objectives and paired 95% intervals against identified reference digests. Vectors 09 and 12 bind these records to both the offline catalog validator and the strict Python models.

Hosts implement the protocol-neutral `ModelProvider.generate` interface. The request carries a stable operation ID for reservation and replay. The response carries token use and estimated USD cost. The OpenAI-compatible provider uses `httpx` with kernel-managed secrets and redaction. The deterministic `OfflineStubProvider` supports replay in CI. Provider-specific dependencies belong in optional host adapters.

Milestone 3A gates `v0.4.0-alpha.1` on a reproducible Prompt Studio comparison of the incumbent, single-shot, best-of-N and reflective search. Its outcome informs the default search strategy. Milestone 3B gates `v0.4.0` on solver integration, isolation, writeback recovery and independent F1–F14 verification.
