---
status: archived
---

# ADR 0009 · Backend catalog and template distribution

**Accepted under the v0.3 backend and RSI template design, D5 and D6.** The task runtime and RSI kernel ship as versioned Python libraries. Prompt Studio ships as a runnable service template. Hosts implement the ontology, evidence, verb and commit interfaces against the same SDK. The Python workspace owns its dependency lock. The browser console lives among the examples and communicates through HTTP and SSE.

A public backend descriptor selects a native export containing the distribution identity, version, entrypoint and contract reference. The release verifier checks the backend reference page, its versioned raw and registry links, and the contract bytes served from the snapshot. Frontend items retain their playground checks. Unlisted fixtures stay outside the public registry and navigation.
