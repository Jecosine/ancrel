#!/bin/sh
# Run against the local debug host documented in expected.md.
set -eu
project=$(cd "$(dirname "$0")/../../packages/backend/python" && pwd)
cli() { uv run --project "$project" ancrel-solver-starter "$@" --json; }
cli health | jq -e '.data.mode == "dev_trusted_local" and .data.ready' >/dev/null
draft=$(cli draft open)
id=$(printf '%s' "$draft" | jq -er '.data.draft_id')
base=$(printf '%s' "$draft" | jq -er '.data.base_revision')
cli draft patch "$id" --base-revision "$base" --expected-draft-revision 1 \
  --search-family local_search --iterations 4 >/dev/null
cli draft diff "$id" | jq -r '.data.diff'
evaluation=$(cli eval run --draft-id "$id")
printf '%s' "$evaluation" | jq -e '.data.tier_outcomes | all(.trust_level == "untrusted")' >/dev/null
eval_id=$(printf '%s' "$evaluation" | jq -er '.data.eval_run.eval_run_id')
preview=$(cli release preview --draft-id "$id" --eval-run-id "$eval_id" | jq -er '.data.preview_id')
code=0
blocked=$(cli release publish --preview-id "$preview" --actor reviewer --reason 'Reviewed synthetic run') || code=$?
test "$code" = 1
printf '%s\n' "$blocked" | jq -er '.error.code | select(.=="UNVERIFIED_RELEASE_BLOCKED")'
run=$(cli experiment run --max-generations 2 --max-evaluations 2 --seed 17)
key=$(printf '%s' "$run" | jq -er '.data | select(.status == "budget_exhausted") | .experiment_id')
cli experiment status "$key" | jq '.data | {status,budget_usage}'
cli experiment archive "$key" --view pareto | jq '.data.frontier_ids'
cli experiment grid "$key" | jq '.data.cells'
cli task events "$key" | jq -e '.data.events[-1].type == "terminal"'
