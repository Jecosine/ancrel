The **File name** label focuses a required text input framed by a path prefix and an extension hint. Its description asks for the file extension, and a **Clear** button appears at the right end of the label row while the field has text. Saving an empty name shows **Enter a file name before saving.** and marks the control invalid; typing a name and saving reports **Saved *name*.**

From the workspace root, build `@ancrel/tokens` and `@ancrel/ui`, then run `pnpm --filter @ancrel/example-field test`.
