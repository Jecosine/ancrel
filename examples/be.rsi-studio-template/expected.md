# Walkthrough output

On a fresh host the diff adds `{{next_step}}` to `system.md`. The question pauses the evaluation with exit 1. After the reviewer replies `continue`, all 12 cases pass. The events command prints ordered JSON records ending in a terminal event and a successful CLI envelope.

The final envelope contains a release ID, the material digest, and an approval attributed to `reviewer`. The target at `prompts/support-summary.yaml` contains the reviewed bundle. Identifiers and timestamps vary per run.
