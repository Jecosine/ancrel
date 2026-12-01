# ob-foundry

Organization-wide reusable engineering infrastructure ecosystem — built for high availability, high concurrency, high performance, and dual human + AI-agent readability.

## Principles

1. **Read-Only Source Provenance**: Source repositories (starting with `rule-studio`) are strictly read-only; all extracted components are cleanly decoupled from business domain logic.
2. **Frontend / Backend Separation**: Distinct layered packages for frontend design system & workspace primitives vs. backend high-concurrency / HA infrastructure.
3. **Human + Agent Dual-Readable**: Every package, token, and component is documented for humans (interactive docs & playground) and machines (`llms.txt`, structured registry, W3C tokens, agent skills).
4. **Design Aesthetic**: Precision developer-tool aesthetic inspired by `https://zeron.sh/` — strict token discipline, clear surface hierarchy, crisp typography, and high-density control-plane ergonomics.

## Status

Bootstrapped — Phase 1 discovery (`rule-studio` frontend audit + `zeron.sh` & dual-readable docs ecosystem research) in progress.
