import { fileURLToPath } from 'node:url'
import type { Descriptor } from '../src/types.js'

export const root = fileURLToPath(new URL('../../../', import.meta.url))
export const fixture = 'tooling/catalog/fixtures/backend/be.example-queue'
export const status = {
  id: 'fe.status-badge', kind: 'react-component', layer: 'frontend', language: 'typescript',
  owner: 'frontend-infra', summary: 'Present status with an icon and a localized label.',
  stability: 'experimental', package: { ecosystem: 'npm', name: '@ancrel/ui' },
  api: { importPath: '@ancrel/ui', symbol: 'StatusBadge' }, editableProps: ['status', 'label'],
  constraints: ['The caller supplies the visible label.'], antiPatterns: ['Communicating status by color alone.'],
  examples: [{ id: 'minimal', entry: 'examples/fe.status-badge/App.tsx', fixture: 'examples/fe.status-badge/', command: 'pnpm test' }],
  docs: 'content/components/status-badge.mdx', provenance: { mode: 'original', origin: 'Ancrel' },
} satisfies Descriptor

export const ime = {
  ...status, id: 'fe.ime', kind: 'library', package: { name: '@ancrel/workspace', ecosystem: 'npm' },
  docs: 'content/components/ime.mdx', api: { importPath: '@ancrel/workspace/keyboard', symbols: ['isImeComposing', 'KeyEventLike'] },
} satisfies Descriptor
export const tokens = {
  ...status, id: 'fe.tokens', kind: 'design-tokens', package: { name: '@ancrel/tokens', ecosystem: 'npm' },
  docs: 'content/components/tokens.mdx', api: { importPath: '@ancrel/tokens', symbols: ['tokenIndex', 'Theme'] },
} satisfies Descriptor
export const code = "import { StatusBadge } from '@ancrel/ui'\r\nexport default () => <StatusBadge status=\"success\" label=\"Done\" />\r\n"

export const wire = {
  schemaVersion: 1, id: status.id, kind: status.kind, layer: status.layer, language: status.language,
  summary: status.summary, owner: status.owner, stability: status.stability, constraints: status.constraints,
  antiPatterns: status.antiPatterns, provenance: status.provenance, docs: 'raw/frontend/status-badge.md',
  examples: status.examples.map(e => ({ ...e, code })), package: { ...status.package, version: '0.1.0' },
  api: { ...status.api, typeRef: 'api/ui/status-badge/index.d.ts', props: [
    { name: 'status', type: 'Status', required: true }, { name: 'label', type: 'string', required: true },
  ] }, tokenDependencies: ['sys.status.success.fg', 'sys.space.inset'],
}
