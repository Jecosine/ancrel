---
name: ancrel
description: Find and use version-matched Ancrel components, design tokens and infrastructure contracts when implementing or migrating a consumer application.
---

1. Read `origin` (or `catalogBase`) and `release` from the consumer's `.ancrel.json`. For the active workspace importer, resolve each installed `@ancrel/*` dependency to its exact lockfile version. If the configuration and lockfile disagree, stop and report the mismatch. Never silently upgrade a dependency or switch releases.
2. GET `<catalogBase>/v/<release>/registry.json`. The snapshot's `llms.txt` also provides an overview. Use these machine endpoints exclusively for discovery. Never scrape HTML. Confirm the index's `release` and `baseUrl` match the requested snapshot. Select a listed item by layer, summary, package and stability.
3. Resolve its `href` (`registry/<id>.json`) against `baseUrl`. Compare the SHA-256 of the downloaded bytes with the index entry's lowercase hexadecimal `sha256` before parsing. Verify the item ID and package version. GET its `docs` (`raw/<section>/<slug>.md`) and the selected `examples[].entry` from the same base. Check the example against `examples[].code`.
4. Implement through the public package exports named by the item. Use the example's imports and behavior, satisfy `constraints`, avoid `antiPatterns` and consult `tokenDependencies` and the snapshot's four token contexts when styling the consumer.
5. Run the consumer's typecheck, lint (including its token rules) and relevant tests. Record the item ID, pinned version and check results. If discovery fails, the digest differs or versions disagree, stop implementation and return the gap report below. For automated replay, return exit code 2 for a release/lockfile mismatch.

## CLI accelerator

When available, use the version-matched `@ancrel/cli` for discovery and consumer checks. Direct HTTP GET remains the zero-install baseline above.

```sh
ancrel list --layer frontend --json
ancrel show fe.button --json
ancrel tokens comp.drawer --theme light --json
ancrel check --project . --json
```

Read the `ancrel.cli.v1` envelope and its diagnostics. Exit 0 means success, 1 identifies usage, lookup or compliance errors, and 2 identifies a configuration, version, availability or integrity failure. For disconnected work, use `--release-dir` or prefetch the required item with `show` and replay it with `--offline`. Record the verified release and diagnostic codes.

## Gap report

```text
Ancrel gap report
Reason: <no matching item | release/lockfile mismatch | integrity mismatch | unavailable data>
Requested capability or item ID: <request>
Snapshot: <catalogBase>/v/<release>/
Installed versions: <package and exact lockfile version, or missing>
Evidence: <searched IDs, HTTP status, expected/actual digest or version>
Needed from maintainer: <missing contract or version decision>
```
