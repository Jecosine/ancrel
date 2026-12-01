# Ancrel catalog core

`buildReleaseModel({ root, release, origin })` reads `catalog/items/*.json` from the repository root. Use the built model from `@ancrel/catalog`. The result is a JSON-serializable snapshot. `items` contains public registry details sorted by id. `unlistedItems` contains the validated internal details. `nav` maps public page slugs to their repository source and release-relative raw paths, with editable prop names for the playground. The model preserves fixture source text, including its line endings.

Frontend descriptors identify the npm package with `package: { ecosystem, name }` and its public export with `api: { importPath, symbol }` or `api: { importPath, symbols }`. The extractor follows the package's exported types to built declarations. A type reference `api/<package>/<path>` corresponds to `packages/frontend/<package>/dist/<path>`. For a React export declared in `dist/<component>/index.d.ts`, its CSS recipe is `src/<component>/<component>.css`.

The extractor returns both direct CSS uses and their full closure. The release item's `tokenDependencies` contains sorted paths from that closure, including primitive `ref.*` targets. The public CSS names come from the built token index. Alias edges come from base and context DTCG sources, so dependencies include overrides for every theme and density.

Backend descriptors supply the human metadata and native package identity. The adapter reads `ancrel.export.json` from `packages/backend/<language>/<slug>/` (TypeScript uses `ts/`). The fixture can be included with `descriptorFiles: [absoluteDescriptorPath]` and `backendDirectories: { 'be.example-queue': absoluteFixtureDirectory }`.

Run `pnpm --filter @ancrel/catalog check:schemas` for offline CLI verification. The command registers the shared item definitions before compiling dependent schemas and enables URI validation with `ajv-formats`. The catalog tests exercise the same five schemas and build missing frontend packages for declaration extraction.

The registry publisher records the current Git commit in `release.json`, so it runs for each release build even when all catalog inputs are cached. The docs production export uses named Turbopack module IDs for repeatable chunks. Assembly compares every candidate file with the immutable snapshot before promoting root aliases.
