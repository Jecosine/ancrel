# Publish a content repository

Run from the Ancrel checkout with Git and the Python workspace installed.

```sh
uv run --project packages/backend/python python examples/be.rsi-content-recipe/recipe.py
```

The example creates a temporary repository on branch `review`. The draft changes a Markdown heading and its YAML title. A file validator checks their format. A separate evaluation compares the titles, and the preview binds the reviewed diff and evidence to the exact bundle bytes. The example supplies a reviewer identity locally.

Approval produces a Git commit. A separately authorized revert restores the previous bundle in another commit. Each successful operation appends an `artifact_emitted` event to the task runtime with the release ID, Git commit and `payload.kind` of `release_committed` or `release_reverted`. The program prints both SSE frames by resuming the durable event log from a cursor.

For your repository, choose a checked-out release branch, put the journal, task database and drafts outside its worktree, and supply your own scope, immutable manifest, validators and evaluation cases. Bundle keys are repository-relative. Each bundle describes the complete selected scope. Omitting a tracked file or setting it to JSON `null` deletes it. Keep the `refs/ancrel/` references with the repository for commit verification and recovery.
