import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const script = fileURLToPath(new URL('../scripts/build.ts', import.meta.url))
const source = fileURLToPath(new URL('../src/', import.meta.url))
function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'ac-tokens-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const src = join(temp, 'src')
  const out = join(temp, 'dist')
  cpSync(source, src, { recursive: true })
  const edit = (file, mutate) => {
    const path = join(src, file)
    const data = JSON.parse(readFileSync(path, 'utf8'))
    mutate(data)
    writeFileSync(path, JSON.stringify(data))
  }
  const build = () => spawnSync(process.execPath, [script, '--src', src, '--out', out], { encoding: 'utf8' })
  return { src, out, build, edit }
}

test('the unmodified fixture passes the same build', t => {
  const result = fixture(t).build()
  assert.equal(result.status, 0, result.stderr)
})

test('N06 rejects a missing light context', t => {
  const f = fixture(t)
  rmSync(join(f.src, 'contexts/theme.light.json'))
  const result = f.build()
  assert.equal(result.status, 1)
  assert.match(result.stderr, /N06 missing context: contexts\/theme\.light\.json/)
})

test('N07 rejects a low-contrast pair and reports both affected densities', t => {
  const f = fixture(t)
  f.edit('contexts/theme.light.json', tree => { tree.sys.ink.primary.$value = tree.sys.surface.panel.$value })
  const result = f.build()
  assert.equal(result.status, 1)
  assert.match(result.stderr, /N07 WCAG contrast failed/)
  const report = JSON.parse(readFileSync(join(f.out, 'reports/contrast.json'), 'utf8'))
  for (const d of ['comfortable', 'compact', 'spacious']) {
    const line = `light/${d} sys.ink.primary sys.surface.panel 1.000 4.5`
    assert.ok(result.stderr.includes(line), line)
  }
  assert.ok(report.failures.length > 0 && report.failures.every(p => p.context.startsWith('light/')))
})

test('N08 rejects the same key written by theme and density', t => {
  const f = fixture(t)
  f.edit('contexts/density.compact.json', tree => {
    tree.sys.surface = { panel: { $type: 'color', $value: '{ref.color.xffffff}' } }
  })
  const result = f.build()
  assert.equal(result.status, 1)
  assert.match(result.stderr, /N08 cross-axis duplicate override: sys\.surface\.panel/)
})

for (const [name, file, mutate, diagnostic] of [
  ['missing context key', 'contexts/theme.light.json', t => { delete t.sys.surface.panel }, /Missing context key sys\.surface\.panel/],
  ['missing frozen token', 'comp.tokens.json', t => { delete t.comp.rail.width }, /Frozen path mismatch: comp\.rail\.width/],
  ['missing alias target', 'sys.tokens.json', t => { t.sys.surface.panel.$value = '{ref.absent}' }, /Missing alias target ref\.absent/],
  ['type mismatch', 'sys.tokens.json', t => { t.sys.surface.panel.$value = '{ref.space.px8}' }, /Type mismatch: sys\.surface\.panel/],
  ['alias cycle', 'ref.tokens.json', t => { t.ref.space.px8.$value = '{ref.space.px8}' }, /Alias cycle: ref\.space\.px8 -> ref\.space\.px8/],
]) {
  test('rejects ' + name, t => {
    const f = fixture(t)
    f.edit(file, mutate)
    const result = f.build()
    assert.equal(result.status, 1)
    assert.match(result.stderr, diagnostic)
  })
}
