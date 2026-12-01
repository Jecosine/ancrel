# Ancrel

Ancrel is the organization’s shared engineering infrastructure. The first release pairs React controls and workspace primitives with scoped design tokens, typed APIs and a versioned catalog for people and agents. Native backend packages will use the same catalog to publish their contracts and reproducible performance measurements.

The lowercase wordmark is **ancrel**. The monochrome SVG mark has a 24 px master and an optically adjusted 16 px variant. See the [approved Ancrel mark and wordmark](docs/brand/candidates-arknights.md) and the [SVG preview](docs/brand/preview-arknights.html).

## Repository layout

| Path | Contents |
|---|---|
| `packages/frontend/{tokens,ui,workspace}` | v0.1 packages and frozen public contracts |
| `packages/frontend/client-core` | Wave 1b transport boundary |
| `packages/backend/{go,python,ts,rust}` | Native workspace and catalog export contracts |
| `apps/docs` and `content/` | Static documentation app scaffold and accepted decisions |
| `etc/` | Reviewed public API snapshots |
| `tooling/lint/ownership/` | Worker path assignments and enforcement |
| `docs/` and `research/` | Architecture, execution plan, brand archive and research |

## Local development

Use Node 22 LTS and pnpm 9.15.0. Static site publication and its tests use Python 3 on Linux or macOS to atomically exchange the published directory. Run the following commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm api:check
pnpm check:ownership W0
```

M0 freezes the three package APIs. The token assets provide a small preview, and the React modules reserve the signatures for M2. Use `pnpm pack:all` to create tarballs in `.release/tarballs/`. The docs, registry, consumer and release commands are reserved for their implementation milestones.

The v0.1 target comprises 14 catalog items delivered via internal static HTTP. Agents start at `skills/ancrel/SKILL.md` and use `llms.txt`, `registry.json` and raw Markdown. The `ancrel` CLI follows in v0.1.1. See the [accepted RFC](docs/rfcs/0001-ob-foundry-ecosystem.md) and [execution plan](docs/plans/wave1-frontend-execution-plan.md).
