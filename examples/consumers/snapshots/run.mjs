import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../../..')
const dir = await mkdtemp(join(tmpdir(), 'snapshot-consumer-'))
const archive = resolve(process.argv[2])
try {
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    private: true, type: 'module', dependencies: { '@ancrel/client-core': 'file:' + archive },
    devDependencies: { typescript: '5.9.3', '@types/node': '22.19.1', ajv: '8.18.0', 'ajv-formats': '3.0.1' },
  }))
  await cp(join(import.meta.dirname, 'check.mts'), join(dir, 'check.mts'))
  for (const name of ['region-snapshot', 'snapshot-ref', 'snapshot-status', 'check-receipt']) {
    const file = 'schemas/' + name + '.v1.json'
    await cp(join(root, file), join(dir, file))
    await cp(join(root, 'schemas/golden-vectors/research-v1', name + '.json'), join(dir, name + '.json'))
  }
  const options = { cwd: dir, stdio: 'inherit' }
  execFileSync('pnpm', ['install', '--ignore-workspace', '--prefer-offline', '--ignore-scripts'], options)
  execFileSync('pnpm', ['exec', 'tsc', '--strict', '--target', 'es2022', '--module', 'NodeNext',
    '--resolveJsonModule', 'check.mts'], options)
  execFileSync(process.execPath, ['check.mjs'], options)
} finally {
  await rm(dir, { recursive: true, force: true })
}
