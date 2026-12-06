Release notes starts selected, so the header control shows the mixed state and the summary reads **1 of 3 files selected**. Selecting Changelog keeps the header mixed. Activating the header control completes the selection and every row becomes checked. Activating it again clears the selection. Each row control changes only its own row.

From the workspace root, build `@ancrel/tokens` and `@ancrel/ui`, then run `pnpm --filter @ancrel/example-checkbox test`.
