import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, symlink, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { scan, scanGit } from '../leak/scan.mjs'

const home = ['', 'Users', ''].join('/')

test('scan nested distributables and releases, including chunk boundaries and packed tarballs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ancrel-dist-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  assert.deepEqual(await scan(dir), [])
  const files = {
    'packages/frontend/ui/dist/sub/a.js': 'x'.repeat(65534) + home + 'example',
    'packages/backend/dist/nested/b.bin': Buffer.from([0, ...Buffer.from('jws/example'), 0xff]),
    '.release/0.1.0/metadata.json': '"rule_studio_meta"',
    '.release/tarballs/ui.tgz': gzipSync('packed rule-studio string'),
    'packages/frontend/ui/src/input': 'rule-studio',
    'packages/frontend/ui/node_modules/foo/dist/sample': home,
    '.release/clean': 'ancrel',
    'packages/frontend/math/dist/license': 'x'.repeat(65518) + 'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT',
    '.release/tarballs/mixed.tgz': gzipSync('FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT\ninfringement'),
    'packages/backend/python/rsi-evolution/src/source.py': 'jws/evolution',
    'packages/backend/python/rsi-solver-starter/src/source.py': 'jws/solver',
    'packages/backend/python/research-workflow/src/source.py': 'jws/workflow',
    'examples/be.research-workflow/walkthrough.py': 'jws/workflow-example',
    'examples/be.rsi-solver-starter/native_cli_wrapper/bridge.rs': 'jws/native',
  }
  for (const [file, contents] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true })
    await writeFile(join(dir, file), contents)
  }
  const results = await scan(dir)
  assert.deepEqual(results.map(hit => hit.marker).sort(), [home, 'infringement', 'jws/', 'jws/', 'jws/', 'jws/', 'jws/', 'jws/', 'rule-studio', 'rule_studio_'])
  assert.ok(results.every(hit => hit.ruleId === 'ac/no-source-leak'))
})

async function repository(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ancrel-paths-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: dir })
  git('init', '-q')
  await mkdir(join(dir, 'docs'))
  await mkdir(join(dir, 'research'))
  return { dir, git }
}

test('tracked text and symlink targets include encoded URIs and escaped separators without disclosing names', async t => {
  const { dir, git } = await repository(t)
  const name = '测试员 private'
  const win = 'C:' + home + name
  const lines = [
    'x'.repeat(65534) + home + name, '/home/' + name, win, win.replaceAll('/', '\\'), win.replaceAll('/', '\\\\'),
    'file://' + encodeURI(home + name), 'link ' + encodeURIComponent(home + name),
    'file://localhost' + home + name, 'file:///C:%5CUsers%5C' + name, '%20' + home + name,
  ]
  await writeFile(join(dir, 'docs/a b.mdx'), lines.join('\n'))
  await writeFile(join(dir, '.hidden'), [home, '/home/', 'rule-studio'].join('\n'))
  await symlink(home + name, join(dir, 'research/link'))
  git('add', '.')
  const hits = await scanGit(dir)
  assert.equal(hits.length, lines.length + 1)
  assert.deepEqual(hits.map(h => h.column), [65535, 1, 1, 1, 1, 1, 6, 1, 1, 4, 1])
  assert.deepEqual(await scanGit(dir, true), hits)
  assert.deepEqual(await scanGit(join(dir, 'research')), hits)
  const run = spawnSync(process.execPath, [join(import.meta.dirname, '../leak/scan.mjs'), '--tracked'], { cwd: dir, encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.equal(run.stdout, '')
  assert.doesNotMatch(run.stderr, /测试员|private|%E6/)
  assert.match(run.stderr, /^docs\/a b.mdx:1:65535 ac\/no-machine-path$/m)
})

test('staged blobs survive renames, deletion and divergent worktree content', async t => {
  const { dir, git } = await repository(t)
  const path = join(dir, 'docs/new.md')
  await writeFile(join(dir, 'old.md'), 'safe')
  await writeFile(join(dir, 'deleted.md'), home + 'private')
  git('add', '.')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'seed')
  git('rm', '-q', 'deleted.md')
  git('mv', 'old.md', 'docs/new.md')
  await writeFile(path, home + 'private')
  assert.deepEqual(await scanGit(dir, true), [])
  assert.equal((await scanGit(dir)).length, 1)
  git('add', '.')
  await writeFile(path, 'safe')
  assert.deepEqual(await scanGit(dir), [])
  assert.deepEqual(await scanGit(dir, true), [{ path: 'docs/new.md', line: 1, column: 1, ruleId: 'ac/no-machine-path' }])
})

test('historical text can cite provenance but machine paths are checked everywhere', async t => {
  const { dir, git } = await repository(t)
  await mkdir(join(dir, 'apps/docs'), { recursive: true })
  await writeFile(join(dir, 'docs/history.md'), 'Home/End rule-studio\n' + home + 'tester')
  await writeFile(join(dir, 'research/source.md'), 'rule-studio')
  await writeFile(join(dir, 'apps/docs/page.ts'), 'rule-studio')
  git('add', '.')
  assert.deepEqual(await scanGit(dir), [
    { path: 'apps/docs/page.ts', line: 1, column: 1, ruleId: 'ac/no-source-leak' },
    { path: 'docs/history.md', line: 2, column: 1, ruleId: 'ac/no-machine-path' },
  ])
})
