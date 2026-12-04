# ACCEPTED — Ancrel v0.3.0 docs and Cloudflare Worker

Stage 4 Round 2 verified implementation commit `f738e8e7297fcda8a7e64e7c54843a196ec3ff8c` on 2026-12-04. The four wildcard negotiation cases that failed at `64b6e9a` and all four controls passed over HTTP against a fresh release. The diff between rounds changes the Worker's Accept scoring and its regression tests.

## Live negotiation results

Wrangler 4.171.0 served `.release/site` through the local `ASSETS` binding. Each row is an independent GET of `/docs/guides/rsi-architecture/` with `User-Agent: curl/8.7.1`. The client checked the response headers and compared the entire body with the corresponding file on disk.

| Case | Accept header | Observed representation |
| --- | --- | --- |
| Round 1 | `text/markdown;q=0.2, text/*;q=0.8` | HTML |
| Round 1 | `text/markdown;q=0.2, */*;q=0.8` | HTML |
| Round 1 | `text/html;q=0, text/*;q=1` | Markdown |
| Round 1 | `text/html;q=0, */*;q=1` | Markdown |
| Control | `text/markdown;q=0.001, */*` | HTML |
| Control | `text/markdown, */*` | Markdown |
| Control | `*/*` | HTML |
| Control | `text/markdown` | Markdown |

All eight responses returned HTTP 200, `Vary: Accept`, and `Cache-Control: public, max-age=300`. The four Markdown responses had `Content-Type: text/markdown; charset=utf-8`, `X-Ancrel-Served-As: markdown`, and a canonical link to the versioned guide. All 5,311 bytes matched `.release/0.3.0/raw/guides/rsi-architecture.md` (SHA-256 `f15e5d2048eaaa7c0fe1fb4965ad94a0874b470f67d0d3492d1c56e9eb3b3f48`). Each HTML response matched the 578-byte public alias page and advertised the Markdown alternate.

The Worker now scores HTML and Markdown independently using the most specific matching range. At equal quality, an explicit Markdown range wins over a wildcard. A bare wildcard keeps the HTML default. The selection reads only the Accept header.

## Release and hosting checks

The review used Node 22.22.0, pnpm 9.15.0, CPython 3.12.15, uv 0.13.7, and `ANCREL_RELEASE=0.3.0`. Turbo ran with caching bypassed. The fresh release gates started with `.release` absent.

| Gate | Result |
| --- | --- |
| `pnpm lint`, `pnpm build`, `pnpm typecheck` | Passed |
| `pnpm test` | 48 workspace tasks passed, including all 11 Cloudflare Worker tests |
| `pnpm registry:build`, `pnpm docs:build`, `pnpm verify:release` | 35 catalog items and 10 schemas. Release integrity and drift checks passed. Both assemblies produced identical SHA-256 digests for all 1,560 files. |
| `pnpm test:e2e` | 60 tests passed across Chromium and WebKit |
| `node tooling/lint/leak/scan.mjs` | Exit 0 with zero findings |
| `wrangler deploy --dry-run` | Passed with the assembled site bound to `ASSETS` |

Additional live checks verified the backend template's exact Markdown bytes, the catalog redirect's `?layer=backend` query, the versioned schema's MIME type and immutable cache policy, the unlisted fixture's 404, and the 405 response to POST with `Allow: GET, HEAD`. A local replay of the workflow's shell steps confirmed the missing-token skip, workers.dev origin, and custom-domain argument using stubbed external calls. The prescribed read-only status check of the protected worktree produced zero bytes before and after verification.

## Guide and sidebar

The guide places v0.3.0 at Strong L1 / L1.5 and describes the v0.4, v0.5, and v1.0 milestones and three engineering red lines. The two agent skill files match byte-for-byte.

Chromium 141.0.7390.37 opened the public alias through the repository's compiled `serve.js` and followed it to the versioned guide. At 1440×900 and native pixel scale, the screenshot shows the selected guide under Start & Concepts, all four Frontend package groups, both Backend groups, and the L1.5 assessment in the article. [View the Chromium screenshot](screenshots-v0.3/05-rsi-guide-and-sidebar.png)
