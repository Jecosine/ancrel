---
name: prompt-studio
description: Review and improve a synthetic support-summary prompt through the local Studio HTTP API.
---

# Prompt Studio

Run `ancrel-prompt-studio scope --json` to find the accepted revision. The default host listens at `http://127.0.0.1:8765`. Set `PROMPT_STUDIO_URL` for another trusted local endpoint. Use a fresh idempotency key for each logical write and reuse that key and the identical payload after a lost response.

1. Open a draft with `draft open`. Read its `draft_id`, `base_revision`, `draft_revision`, and `bundle` from `data`.
2. Send the bundle to `prompt inspect_rubric`, `prompt lint_variables`, or `prompt synthesize_candidate` with `--body '{"bundle": ...}'`. Synthesis returns a proposed bundle.
3. Apply the proposal with `draft patch DRAFT --base-revision BASE --expected-draft-revision N --body '{"bundle": ...}'`. Inspect `draft diff DRAFT`.
4. Run `eval run --draft-id DRAFT --ask`. Exit 1 with `WAITING_INPUT` supplies the question and response command. Show these to the human reviewer. Follow the receipt with `task events TASK --follow`.
5. Ask the human to run `intervention respond QUESTION --target-revision DIGEST --response continue --actor reviewer`. Read the four-state verdict and the individual case outcomes from `data.evaluation`.
6. Pin the material with `release preview --draft-id DRAFT --eval-run-id EVAL`. Show the human the diff, evaluation, target, pre-image digest and expiry. The human can run `release publish --preview-id PREVIEW --actor reviewer --reason "Reviewed all case outcomes"`.
7. Internal rollback appends a new revision containing the previous accepted material with `release rollback --kind internal_rollback --release-id RELEASE --base-revision REV --actor reviewer`. A human can separately revert the workspace file with `--kind external_revert --release-id RELEASE --target-uri prompts/support-summary.yaml --expected-target-digest DIGEST --actor reviewer`.

Use `eval run --no-wait` to return a queued receipt immediately. After a restart, use `release status PREVIEW` to inspect writeback reconciliation. Supply the published material SHA-256 from the preview as the expected digest for external revert.

Read one `ancrel.cli.v1` envelope per command. Follow mode writes event records as NDJSON before its final envelope. Success exits 0. Waiting tasks, conflicts and transport failures exit 1. Usage and input validation errors exit 2. Inspect `error` or `diagnostics` and `next`. Refresh the draft and preview after a revision conflict. Request human approval for reviewer-only operations.

## Experiments

The default durable host runs these commands offline. Each search pins the accepted prompt bundle and records its budget ledger and candidate archive in the workspace.

```sh
ancrel-prompt-studio experiment run --strategy reflective --seed 42 --max-cost-usd 2 --max-generations 6 --no-wait --idempotency-key search-001
ancrel-prompt-studio experiment status EXPERIMENT_ID
ancrel-prompt-studio experiment archive EXPERIMENT_ID
ancrel-prompt-studio experiment compare --seed 42 --max-generations 6 --max-evaluations 6 --arms incumbent,single_shot,best_of_n,reflective --idempotency-key blind-001
```

Run and compare pin the accepted revision. Use `--if-match REVISION` to require a particular revision. Run returns an `Experiment` with the task ID for `task events TASK --follow`. Archive returns the retained nodes and archive snapshot. Compare returns a four-arm `BlindTestComparison` under identical per-arm limits.

Inspect each comparison winner with `experiment archive prompt-study/COMPARISON_ID/ARM`. Each study has four sealed queries. Reuse the same idempotency key to retrieve a completed command. For an independent repetition, start the host with a fresh workspace and the same accepted bundle.
