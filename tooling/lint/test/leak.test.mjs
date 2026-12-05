import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { scan } from '../leak/scan.mjs'

test('scan nested distributables and releases, including chunk boundaries and packed tarballs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ancrel-dist-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  assert.deepEqual(await scan(dir), [])
  const files = {
    'packages/frontend/ui/dist/sub/a.js': 'x'.repeat(65534) + '/Users/example',
    'packages/backend/dist/nested/b.bin': Buffer.from([0, ...Buffer.from('jws/example'), 0xff]),
    '.release/0.1.0/metadata.json': '"rule_studio_meta"',
    '.release/tarballs/ui.tgz': gzipSync('packed rule-studio string'),
    'packages/frontend/ui/src/input': 'rule-studio',
    'packages/frontend/ui/node_modules/foo/dist/sample': '/Users/',
    '.release/clean': 'ancrel',
    'packages/frontend/math/dist/license': 'x'.repeat(65518) + 'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT',
    '.release/tarballs/mixed.tgz': gzipSync('FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT\ninfringement'),
    'packages/backend/python/rsi-evolution/src/source.py': 'jws/evolution',
    'packages/backend/python/rsi-solver-starter/src/source.py': 'jws/solver',
    'examples/be.rsi-solver-starter/native_cli_wrapper/bridge.rs': 'jws/native',
  }
  for (const [file, contents] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true })
    await writeFile(join(dir, file), contents)
  }
  const results = await scan(dir)
  assert.deepEqual(results.map(hit => hit.marker).sort(), ['/Users/', 'infringement', 'jws/', 'jws/', 'jws/', 'jws/', 'rule-studio', 'rule_studio_'])
  assert.ok(results.every(hit => hit.ruleId === 'ac/no-source-leak'))
})
