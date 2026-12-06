A mountain silhouette loads lazily. If loading fails, the placeholder shows a small image outline and the words “Mountain silhouette”. Point at a missing source swaps the address without remounting, and a new source is attempted even after a failure. Restore the original source brings the image back.

From the workspace root, build `@ancrel/tokens` and `@ancrel/ui`, then run `pnpm --filter @ancrel/example-safe-image test`.
