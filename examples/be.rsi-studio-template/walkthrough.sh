#!/bin/sh
# Run against a fresh local host. Every mutation travels through its HTTP client.
set -eu
cli() { ancrel-prompt-studio "$@" --json; }
draft=$(cli draft open)
draft_id=$(printf '%s\n' "$draft" | jq -er '.data.draft_id')
base=$(printf '%s\n' "$draft" | jq -er '.data.base_revision')
payload=$(printf '%s\n' "$draft" | jq -c '{bundle:.data.bundle}')
candidate=$(cli prompt synthesize_candidate --body "$payload" | jq -ec '.data')
cli draft patch "$draft_id" --base-revision "$base" --expected-draft-revision 1 --body "$candidate" >/dev/null
cli draft diff "$draft_id" | jq -r '.data.diff'
code=0
waiting=$(cli eval run --draft-id "$draft_id" --ask) || code=$?
test "$code" -eq 1
printf '%s\n' "$waiting" | jq -e '.error.code == "WAITING_INPUT"' >/dev/null
question=$(printf '%s\n' "$waiting" | jq -er '.data.intervention_id')
target=$(printf '%s\n' "$waiting" | jq -er '.data.target_revision')
result=$(cli intervention respond "$question" --target-revision "$target" --response continue --actor reviewer)
printf '%s\n' "$result" | jq -e '.data.evaluation | .verdict == "passed" and .unique_case_count == 12' >/dev/null
eval_id=$(printf '%s\n' "$result" | jq -er '.data.evaluation.eval_run_id')
task_id=$(printf '%s\n' "$result" | jq -er '.receipt.task_id')
cli task events "$task_id" --follow
preview=$(cli release preview --draft-id "$draft_id" --eval-run-id "$eval_id")
preview_id=$(printf '%s\n' "$preview" | jq -er '.data.preview_id')
cli release publish --preview-id "$preview_id" --actor reviewer --reason 'Reviewed twelve synthetic summaries'
