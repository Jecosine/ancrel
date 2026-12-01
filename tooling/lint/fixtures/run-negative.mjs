import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const suite = fileURLToPath(new URL('./negative/', import.meta.url))
const required = ['N01', 'N02', 'N03', 'N04', 'N05', 'N09', 'N15a', 'N15b', 'N15c', 'N15d', 'expired-exception']
const read = file => readFileSync(file, 'utf8')
function run(entry, args, cwd, input) {
  const result = spawnSync(process.execPath, [entry, ...args], { cwd, input, encoding: 'utf8' })
  if (result.error) throw result.error
  assert.equal(result.signal, null, entry + ' terminated by ' + result.signal)
  return { status: result.status, output: stripVTControlCharacters((result.stdout + result.stderr).trim()) }
}
function cli(name) {
  const dir = join(root, 'node_modules', name)
  return resolve(dir, JSON.parse(read(join(dir, 'package.json'))).bin[name])
}
function invoke(tool, dir) {
  if (tool === 'depcruise') {
    const cwd = mkdtempSync(join(tmpdir(), 'ancrel-deps-'))
    try {
      cpSync(dir, cwd, { recursive: true })
      cpSync(join(root, 'tsconfig.base.json'), join(cwd, 'tsconfig.base.json'))
      const dirs = readdirSync(dir)
      const result = run(cli('dependency-cruiser'), ['-c', join(root, '.dependency-cruiser.cjs'), '-T', 'err', ...dirs], cwd)
      return { ...result, ids: [...result.output.matchAll(/^\s*(?:error|warn) ([\w-]+):/gm)].map(m => m[1]) }
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }
  if (tool === 'leak') {
    const result = run(join(root, 'tooling/lint/leak/scan.mjs'), [dir], root)
    return { ...result, ids: result.output.split('\n').filter(Boolean).map(line => JSON.parse(line).ruleId) }
  }

  // Feed the actual CLI the production filename. Fixture trees stay outside
  // the source packages even while other workers are editing those packages.
  const files = readdirSync(dir, { recursive: true }).filter(path => /\.(?:css|[jt]sx?)$/.test(path))
  assert.equal(files.length, 1, dir)
  const path = files[0]
  const args = ['--stdin-filename', path, '-f', 'json']
  if (tool === 'eslint') args.push('--stdin')
  else if (tool === 'stylelint') args.push('--config', 'tooling/lint/fixtures/stylelint.config.mjs')
  else throw new Error('Unknown tool ' + tool)
  const result = run(cli(tool), args, root, read(join(dir, path)))
  const reports = JSON.parse(result.output)
  const ids = tool === 'eslint' ? reports.flatMap(r => r.messages.map(m => m.ruleId)) : reports.flatMap(r => r.warnings.map(w => w.rule))
  return { ...result, ids }
}

const cases = readdirSync(suite, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
for (const id of required) assert.ok(cases.includes(id), 'Missing fixture ' + id)
for (const id of cases) {
  try {
    const dir = join(suite, id)
    const { tool, ruleId, exitCode } = JSON.parse(read(join(dir, 'expected.json')))
    assert.ok([1, 2].includes(exitCode), 'Expected a failure exit code')
    for (const kind of ['invalid', 'valid']) {
      const { status, output, ids } = invoke(tool, join(dir, kind))
      assert.equal(status, kind === 'valid' ? 0 : exitCode, output)
      assert.deepEqual([...new Set(ids)], kind === 'valid' ? [] : [ruleId], output)
    }
    console.log(id + ' passed (' + ruleId + ' and positive control)')
  } catch (error) {
    console.error(id + ' failed: ' + error.message)
    process.exitCode = 1
  }
}
