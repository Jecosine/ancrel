---
status: archived
---

# ADR 0011 · Fail-closed container sandbox and scoped code ontology

**Accepted under the v0.4 RSI and solver platform design, D2, D3 and gates F9–F12.** A solver candidate can change the code that produces a schedule. Its verifier, benchmarks and evaluation policy belong to the host. The host pins the immutable file manifest before opening the draft. It checks added, modified, deleted and renamed paths against that digest and the mutable allowlist before storing the draft or scheduling evaluation. Immutable rules take precedence. A scope violation raises `IMMUTABLE_PATH_VIOLATION` (HTTP 409).

The ontology adapter examines filesystem entries before dereferencing them. It rejects symlinks, absolute paths, traversal components and NUL bytes. It normalizes line endings and orders paths before producing a digest or unified diff. Python changes undergo syntax and forbidden import/call checks. Native code requires a host static-safety hook and isolated compilation. These checks complement runtime isolation.

The default solver runner probes the configured Docker or Podman daemon with a real handshake. Before launch it checks the requested isolation, network, read-only root, health and resource limits. Missing enforcement raises retryable `SANDBOX_CAPABILITY_UNAVAILABLE` (HTTP 503, CLI exit 1). It starts a digest-pinned image under an unprivileged identity with networking disabled, a read-only root, bounded scratch space, all capabilities dropped, no new privileges, and CPU, memory and PID limits. The host enforces elapsed time and combined output limits and confirms container termination and cleanup. CPU rate and cumulative CPU time are separate constraints. The runner must enforce the requested cumulative ceiling and settle the budget using measured CPU and wall time. Unavailable measurements remain null.

Only trusted host code resolves the candidate and case directories for read-only mounts. The independent sealed judge receives the frozen artifact URI and digests, verifies the bytes, and reads them under its deployment identity. Provision directory traversal and file-read access for that identity while keeping hidden cases inaccessible to the search identity. Only aggregate results cross the judge boundary. A trusted-local profile for synthetic debugging requires explicit opt-in and carries untrusted evidence. Container unavailability on the default profile fails before candidate execution.
