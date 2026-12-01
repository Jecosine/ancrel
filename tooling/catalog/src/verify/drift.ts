import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { tokenIndex } from '@ancrel/tokens'
import { sourceFile } from '../descriptor.js'
import { extractTokenDependencies, readTokenGraph } from '../extract/tokens.js'
import { isMain, releaseVersion } from '../publish/files.js'
import type { RegistryItem } from '../types.js'
import { parseHtml } from './markup.js'
import { repoRoot, siteRoot } from './serve.js'

export function checkProps(html: string, expected: string[], page: string) {
  const tables = parseHtml(html).querySelectorAll('table')
  for (const table of tables) {
    const [header, ...rows] = Array.from(table.rows)
    const column = Array.from(header?.cells ?? []).findIndex(cell =>
      /^(?:prop(?:erty)?(?: name)?|name|属性(?:名|名称)?|名称)$/i.test(cell.textContent.trim()))
    if (column === -1) continue
    const actual = rows.map(row => row.cells[column]?.textContent.trim())
    assert.deepEqual(actual.sort(), [...expected].sort(), 'Props names differ: ' + page)
    return
  }
  throw new Error('Missing rendered Props table: ' + page)
}

export async function drift(site = siteRoot, root = repoRoot) {
  const snapshot = join(site, 'v', releaseVersion())
  const registry = JSON.parse(await readFile(join(snapshot, 'registry.json'), 'utf8'))
  const graph = await readTokenGraph(join(root, 'packages/frontend/tokens'))
  for (const { href } of registry.items) {
    const item: RegistryItem = JSON.parse(await readFile(await sourceFile(snapshot, href), 'utf8'))
    for (const example of item.examples) {
      const expected = Buffer.from(example.code)
      for (const directory of [root, snapshot]) {
        const actual = await readFile(await sourceFile(directory, example.entry))
        assert(actual.equals(expected), 'Example byte drift: ' + example.entry)
      }
    }
    if (item.kind !== 'react-component') continue
    const packageDir = item.package.name.slice('@ancrel/'.length)
    assert(item.api.typeRef.startsWith('api/' + packageDir + '/'), item.id + ' invalid typeRef')
    const recipe = dirname(item.api.typeRef.slice(('api/' + packageDir + '/').length))
    const cssFile = join('packages/frontend', packageDir, 'src', recipe, basename(recipe) + '.css')
    const css = await readFile(await sourceFile(root, cssFile), 'utf8')
    const { closure } = extractTokenDependencies(css, tokenIndex, graph)
    assert.deepEqual(item.tokenDependencies, closure, 'CSS tokenDependencies drift: ' + item.id)
    const page = join(snapshot, 'docs/frontend', item.id.slice(3), 'index.html')
    if (existsSync(page)) checkProps(await readFile(page, 'utf8'), item.api.props.map(p => p.name), page)
  }
}

if (isMain(import.meta.url)) await drift()
