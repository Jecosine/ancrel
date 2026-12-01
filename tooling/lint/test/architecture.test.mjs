import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
test('architecture checks real module edges in both directions and permits type-only token imports', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'ancrel-graph-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await cp(join(root, 'tsconfig.base.json'), join(cwd, 'tsconfig.base.json'))
  const files = {
    'packages/frontend/tokens/src/index.ts': 'import "node:fs"; import "./data.js"; export type { X } from "external-types"',
    'packages/frontend/tokens/src/data.ts': 'export const data = 1',
    'packages/frontend/client-core/src/index.ts': 'import "@ancrel/workspace"',
    'packages/frontend/ui/src/index.ts': 'import "../../../backend/shared.ts"; import "./local.ts"; import "rule-studio/private"',
    'packages/frontend/ui/src/local.ts': 'import "./index.ts"',
    'packages/backend/shared.ts': 'import "@ancrel/tokens"',
    'tooling/docs-helper/index.ts': 'import "../../examples/view.ts"',
    'examples/view.ts': 'export const view = true',
  }
  for (const [file, contents] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, file)), { recursive: true })
    await writeFile(join(cwd, file), contents)
  }
  const output = execFileSync(process.execPath, [
    join(root, 'node_modules/dependency-cruiser/bin/dependency-cruise.mjs'), '-c', join(root, '.dependency-cruiser.cjs'),
    '-T', 'json', 'packages', 'tooling',
  ], { cwd, encoding: 'utf8' })
  const graph = JSON.parse(output)
  const hits = name => graph.summary.violations.filter(v => v.rule.name === name)
  assert.equal(hits('no-circular').length, 1)
  assert.equal(hits('no-fe-be-cross').length, 2)
  assert.equal(hits('no-ui-client-core').length, 1)
  assert.equal(hits('no-docs-reverse').length, 1)
  assert.equal(hits('no-source-repo-path').length, 1)
  const tokens = graph.modules.find(module => module.source === 'packages/frontend/tokens/src/index.ts')
  assert.deepEqual(hits('no-tokens-runtime').map(v => v.to), ['fs'], JSON.stringify(tokens.dependencies, null, 2))
})
