---
status: archived
---

# ADR 0003 · Registry v1 contracts

**Accepted under D1 and D5.** The catalog uses Ancrel package names under `@ancrel/*` and the `ac` UI namespace. Agents select a release with `.ancrel.json` and start discovery at `skills/ancrel/SKILL.md`.

1. Registry v1 distinguishes React components with props and token dependencies, frontend libraries or design tokens with exported symbols, and backend libraries, service templates or API contracts with native entrypoints and contract references.
2. Original implementations can cite audited sources through `provenance.references[]`. Extracted items carry the source repository, full commit, path, changes and rights. D5 fixes rights for this release at `org-internal; approved-by=owner; ref=item-15`.
3. The optional `unlisted` flag defaults to false. Internal fixtures exercise backend validation while the published index contains only listed items.

The descriptor owns human-authored facts. The compiler derives versions, props, token dependencies and SHA-256 from package artifacts and final detail bytes. See [Ancrel system architecture §3.5](../../docs/rfcs/0001-ob-foundry-ecosystem.md).
