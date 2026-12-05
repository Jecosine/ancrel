---
name: solver-starter
description: Inspect scheduling experiments, verify solver drafts and review accepted revisions over HTTP.
---

# Solver Starter

Use `ancrel-solver-starter` with `--url` or `SOLVER_URL` (default http://127.0.0.1:8770).
Each command emits an `ancrel.cli.v1` record. Exit 0 means success, 1 means host or domain
failure and 2 means invalid input. Read `error.code` before retrying a mutation. Supply an
`--idempotency-key` and preserve the original payload on retry.

1. Run `health` and `scope`. Production evaluation requires a healthy isolated runner. The
   explicit `SOLVER_MODE=dev_trusted_local` host profile produces untrusted evidence.
2. Use `draft open`, then `draft patch ID --base-revision REV --expected-draft-revision 1
   --search-family local_search --iterations 8`. Inspect `draft diff ID` before `eval run
   --draft-id ID`. Read the tier outcomes, counterexamples and measured cost.
3. Run `experiment run --seed 17 --max-generations 2 --max-evaluations 2 --no-wait`. Use
   `experiment status ID`, `task events ID`, `experiment archive ID --view pareto` and
   `experiment grid ID`. The SSE resource is `/api/v1/tasks/ID/events` with
   `Accept: text/event-stream` and `Last-Event-ID` for resumption.
4. After completion, `draft open --experiment-id ID` loads the frozen winner. With a
   configured sealed judge, use `eval run --draft-id DRAFT --experiment-id ID
   --tier tier2_sealed_holdout`. Only the fixed winner may spend its experiment's quota.
   `experiment compare` compares the four search arms on one common budget.
5. Use `release preview --draft-id DRAFT --eval-run-id EVAL`. A human reviewer supplies a
   reason and sends `release publish --preview-id PREVIEW --actor reviewer --reason TEXT`.
   Production requires a host-configured reviewer token in `SOLVER_REVIEWER_TOKEN`. Revert
   the active release using `release revert --release-id RELEASE --actor reviewer --reason TEXT`.
   Development-only evidence and local debug runs are blocked at publication.
