import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('W2a accepts its components and rejects untracked, staged and committed changes to frozen types', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'ac-ownership-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd })
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.invalid')
  git('commit', '-qm', 'base', '--allow-empty')
  const base = git('rev-parse', 'HEAD').toString().trim()
  const script = fileURLToPath(new URL('./check.mjs', import.meta.url))
  const check = () => spawnSync(process.execPath, [script, 'W2a', '--base', base], { cwd, encoding: 'utf8' })
  const dir = join(cwd, 'packages/frontend/ui/src/button')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.tsx'), '')
  writeFileSync(join(cwd, 'pnpm-lock.yaml'), '')
  assert.equal(check().status, 0)
  writeFileSync(join(dir, 'types.ts'), '')
  const expectFailure = () => {
    const result = check()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /outside ownership:[\s\S]+button\/types\.ts/)
  }
  expectFailure()
  git('add', '.')
  expectFailure()
  git('commit', '-qm', 'change frozen type')
  expectFailure()
})
