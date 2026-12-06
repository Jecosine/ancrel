The release view opens on **Checks**, a table of the three release checks with their status and duration. Press ArrowRight on **Checks** to move the focus ring to **Artifacts**; the panel stays on Checks until you press Enter. **Rollback** is disabled, so the arrow keys and Home/End skip it and wrap from **Artifacts** back to **Summary**.

Build `@ancrel/tokens` and `@ancrel/ui` from the workspace root, then run `pnpm --filter @ancrel/example-tabs test`.
