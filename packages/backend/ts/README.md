# Ancrel backend · ts

Wave 2 reserves this directory for a dedicated `@ancrel/*` backend package. Use one `package.json` per backend package and run `pnpm --filter @ancrel/<name> test` in its native workspace. An ADR must admit backend TypeScript packages to the pnpm workspace. Frontend and backend packages have independent dependency graphs.

The language build emits `ancrel.export.json` for the catalog adapter. Include `id` (`be.*`), `ecosystem`, `name`, `version`, `entrypoint`, `contractRef` and `testCommand`. Each optional benchmark records commit, hardware, runtime, concurrency, warmup and raw results. The adapter reads the manifest and validates the export against `schemas/backend-export.v1.json`.

Publish the design in `content/rfc/` and link its item ID and first release when shipped. A path-filtered CI job will run native tests and upload the export artifact. v0.1 reserves registry coverage for an unlisted backend fixture. See [RFC-0001 §3.4](../../../docs/rfcs/0001-ob-foundry-ecosystem.md).
