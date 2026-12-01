import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { extractTokenDependencies } from '../src/extract/tokens.js'
import type { ReleaseModel } from '../src/model.js'
import { projectMarkdown } from '../src/project/index.js'
import { checkRights } from '../src/publish/index.js'
import { root, status } from './data.js'

const model: ReleaseModel = {
  release: '0.1.0', baseUrl: 'https://example.test/v/0.1.0/', tokens: [], nav: [], items: [], unlistedItems: [],
}

describe('projected Markdown', () => {
  it.each(['<Callout />', '<Demo id={id} />', '{1 + 1}', 'import thing from "module"', 'export const x = 1'])(
    'rejects %s with the source location', async value => {
      await expect(projectMarkdown(root, 'page.mdx', '# Intro\n\n' + value, model)).rejects.toThrow(/page\.mdx:3:/)
    })
  it('preserves included CRLF and embedded fences, and strips frontmatter', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ancrel-include-'))
    try {
      const contents = 'export const s = "```"\r\n// <Widget />\r\n'
      await writeFile(join(dir, 'example.ts'), contents)
      const result = await projectMarkdown(dir, 'page.mdx', '---\ntitle: Intro\n---\n\n<Include path="example.ts" />', model)
      expect(result.title).toBe('Intro')
      expect(result.body).toContain(contents)
      expect(result.body).not.toContain('title:')
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

it('collects public fallback references and rejects undeclared private or unknown public names', () => {
  const index = [{ cssVar: '--ac-sys-size', path: 'sys.size' }]
  const graph = new Map([['sys.size', new Set<string>()]])
  const extract = (css: string) => extractTokenDependencies(css, index, graph).direct
  expect(extract('.a{width:var(--ac-private-size,var(--ac-sys-size));--ac-private-size:0}')).toEqual(['sys.size'])
  for (const layer of ['ref', 'sys', 'comp', 'private']) {
    expect(() => extract('.a{width:var(--ac-' + layer + '-missing)}')).toThrow(/Unknown CSS token/)
  }
})

it('gates pending rights even for unlisted items, and warns in development', () => {
  const item = { id: 'fe.resizable-split', provenance: { mode: 'extracted' as const,
    rights: 'org-internal; approved-by=PENDING; ref=15', origin: 'test', commit: 'fixture', path: 'example', changes: 'fixture' } }
  const snapshot = { ...model, unlistedItems: [item] }
  expect(() => checkRights(snapshot, true)).toThrow(/PENDING.*fe.resizable-split/)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try { checkRights(snapshot, false); expect(warn).toHaveBeenCalledWith(expect.stringContaining('PENDING')) }
  finally { warn.mockRestore() }
})

it('keeps multiline public types in one GFM table cell', async () => {
  const modelWithItem: ReleaseModel = { ...model, items: [{
    ...status, schemaVersion: 1, examples: [], tokenDependencies: [],
    package: { ...status.package, version: model.release },
    api: { ...status.api, typeRef: 'api/ui/status-badge/index.d.ts',
      props: [{ name: 'labels', type: 'Partial<{\n  yes: string;\n}>', required: false }] },
  }] }
  const { body } = await projectMarkdown(root, 'field.mdx', '<Props item="fe.status-badge" />', modelWithItem)
  expect(body).toContain('| `labels` | `Partial<{ yes: string; }>` |')
})
