# RSI v1 interoperability vectors

Each file names its schema relative to `schemas/`. Validate each object in `records` against that schema. The surrounding object groups related messages and carries transport expectations. Timestamps use UTC. Digests are lowercase SHA-256 hex over UTF-8 bytes. The evaluation verdict digest in vector 07 hashes the full evaluation run serialized with sorted keys and no whitespace.

| File prefix | Schema | Expected behavior |
| --- | --- | --- |
| 01 | cli-envelope | Catalog version succeeds with exit 0. Waiting for a human returns exit 1, a task receipt and a next command. |
| 02 | cli-envelope | Key reuse with a different digest and stale base revision each return exit 1 with distinct codes and details. |
| 03 | rsi-ontology | The draft retains the accepted base across an edit. The patch carries a unified diff and compares the previous draft revision. |
| 04 | rsi-task | The task head points to the waiting run. Its three ordered events end at the head cursor. The question binds the run fence and target revision. |
| 05 | rsi-task | Replay starts after the larger of the query and header cursors. Each connection supplies literal SSE frames. Heartbeats leave the cursor intact and the final durable event closes the stream. |
| 06 | rsi-eval | Each of four runs evaluates the same three unique case IDs across five suite memberships. Coverage, trust and violations travel with the verdict. |
| 07 | rsi-release | The preview pins the draft material, base, diff, target and evaluation. Explicit acknowledgment identifies the reviewer and the applicable policy. |
| 08 | rsi-release | Two alternative recoveries follow the same applied write. A matching post-image permits reconciliation. A third-party digest holds the conflict. Only external revert carries a target precondition. |

Run `pnpm --filter @ancrel/catalog test` at the repository root. In `packages/backend/python`, run `uv run python -B -m pytest` for independent Draft 2020-12 validation and Python model round trips.
