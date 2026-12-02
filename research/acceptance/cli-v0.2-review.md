# ACCEPTED — @ancrel/cli 0.2.0

Independent Stage 4 verification of `Jecosine/w-cli-ancrel` at `db2d1d9b57095194f5c3b1afad0baa5823905659`, reviewed on `Jecosine/w-cli-stage4-acceptance` with Node 22.22.0 and pnpm 9.15.0. All four Round 2 findings are resolved. The original 13 binary checks passed against an isolated installation of the packed CLI, and all 486 workspace tests passed.

## Round 2 reproductions

I replayed the eight-case shell probe from the Round 2 review against the rebuilt binary. The project's release pin was 0.2.0. The CSS fixtures used `.ac-button`, `check --strict` and the repository’s Stylelint configuration.

| Fixture | CLI exit | Stylelint exit | CLI diagnostic |
| --- | ---: | ---: | --- |
| Manifest requires peer `@ancrel/ui@0.1.0` | 2 | — | `AC_VERSION_MISMATCH` |
| Same peer declaration with 0.2.0 installed | 2 | — | `AC_VERSION_MISMATCH` |
| Same declaration and installation, with npm v3 lock specifying 0.1.0 and resolving 0.2.0 | 2 | — | `AC_VERSION_MISMATCH` |
| Manifest corrected to 0.2.0, installed package removed, stale npm peer specifier retained | 2 | — | `AC_VERSION_MISMATCH` |
| `color-mix(in srgb, light-dark(var(--ac-sys-ink-primary), currentColor), transparent)` | 0 | 0 | None |
| `CanvasText` outside forced-colors mode | 1 | 2 | `AC_RAW_COLOR_OVERRIDE` |
| `oklab(none none none)` | 1 | 2 | `AC_RAW_COLOR_OVERRIDE` |
| `CanvasText` inside `@media (forced-colors: active)` | 0 | 0 | None |

The five Round 1 probes also passed. Hex, named red and numeric OKLCH yielded exit 1. Both incompatible optional-dependency declarations yielded exit 2, including with the pinned version installed. Separate strict checks for `var(--ac-sys-ink-primary)`, `transparent`, `currentColor` and `inherit` each returned 0 with empty diagnostics.

I inspected all 12 files in `654b625..db2d1d9`. The CLI checks manifest and active lockfile peer declarations against the selected release. The CLI and Stylelint share the code for classifying color keywords and detecting forced-colors media contexts. The copy bundled in the CLI matched the shared source byte for byte.

## Repository and package gates

| Command | Exit | Evidence |
| --- | ---: | --- |
| `pnpm install --frozen-lockfile` | 0 | All 41 workspace projects, lockfile current |
| `pnpm build` | 0 | 6/6 Turbo tasks |
| `pnpm typecheck` | 0 | 44/44 tasks |
| `pnpm test` | 0 | 46/46 tasks. 472 Vitest tests in 80 files and 14 Node tests, including 96 CLI tests in the Vitest total |
| `pnpm lint` | 0 | 1/1 task, 413 modules, 1,146 dependencies, zero dependency violations and zero design-lint exceptions |
| `pnpm check:ownership CLI --base 'ea9a768^'` / `node tooling/lint/leak/scan.mjs` | 0 / 0 | 25 owned paths after the lockfile exemption, zero leak findings |
| `pnpm catalog:build` | 0 | 7/7 tasks against a fresh release directory, 32 items |
| `pnpm catalog:verify` | 0 | 14/14 tasks. HTTP integrity and drift checks passed. Repeat builds matched all 1,419 paths and SHA-256 digests |
| `node examples/consumers/run.mjs` | 0 | Vite/React 18 and Next/React 19 each passed both browser theme scopes |
| `pnpm --dir tooling/cli pack --pack-destination "$tmp"` | 0 | 18 archive members. All 17 distribution files matched the archive payload |
| `pnpm exec publint "$tgz"` / `pnpm exec attw --pack "$tgz" --profile esm-only` | 0 / 0 | publint clean. ATTW resolved the Node ESM and bundler entry points |

Turbo recorded zero cache hits for the gates above. The CLI archive SHA-256 was `20726a3e00292ea4275e8684dbd4ba3358e4c63bcd87c70e7b527acf8d48e3a7`. The archive and distribution scan found zero forbidden source paths or common credential signatures. The source audit found no HTML scraping or React/DOM imports.

## Packed binary checks

I installed the archive in a temporary consumer and invoked its `node_modules/.bin/ancrel`. All 13 cases emitted one newline-terminated `ancrel.cli.v1` JSON document with empty stderr. I checked the eight envelope keys, `ok`, and agreement between the JSON and process exit codes.

| Cases | Exit | Observed |
| --- | --- | --- |
| HTTP list, show and tokens | 0 / 0 / 0 | A loopback `serve.js` instance served 32 distinct IDs, the `fe.unified-diff-block` detail and one `comp.drawer` token with only `dark/compact`. All three runs reported HTTP mode and verified SHA-256 |
| Offline list and show after server shutdown | 0 / 0 | Both returned cache mode, verified SHA-256 and data identical to their online results |
| One byte changed in the cached detail / empty offline cache | 2 / 2 | `AC_CACHE_INTEGRITY_FAILED` / `AC_CACHE_MISSING` |
| `show fe.unifed-diff-blok` | 1 | `AC_ITEM_NOT_FOUND` with `fe.unified-diff-block` as the first suggestion |
| Clean consumer / deep import / unknown token / strict hex override / mismatched release pin | 0 / 1 / 1 / 1 / 2 | Clean fixture passed. Others returned `AC_DEEP_IMPORT`, `AC_UNKNOWN_TOKEN`, `AC_RAW_COLOR_OVERRIDE` and `AC_VERSION_MISMATCH`, respectively |

An additional invalid-flag check returned exit 1 and `AC_USAGE`. Read-only Git status for the protected rule-studio checkout was empty before and after verification.
