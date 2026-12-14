import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const cache = resolve('.packages')
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const manifest = read('package.json')
const names = Object.keys(manifest.dependencies).filter(name => name.startsWith('@ancrel/'))
const pnpm = (cwd, ...args) => execFileSync('pnpm', args, { cwd, stdio: 'inherit' })
const packed = process.env.ANCREL_TARBALL_DIR
mkdirSync(cache, { recursive: true })
if (!packed) pnpm(root, ...names.flatMap(name => ['--filter', name]), 'run', 'build')
for (const name of names) {
  const slug = name.split('/')[1]
  const directory = join(root, 'packages/frontend', slug)
  const { version } = read(join(directory, 'package.json'))
  if (!packed) pnpm(directory, 'pack', '--pack-destination', cache)
  // Stable local aliases keep the tracked manifest unchanged between releases.
  const archive = join(packed || cache, 'ancrel-' + slug + '-' + version + '.tgz')
  copyFileSync(archive, join(cache, slug + '.tgz'))
}
// Keep the adapter local so the isolated app resolves its own React and client.
copyFileSync(join(import.meta.dirname, 'console-stream.ts'), join(cache, 'console-stream.ts'))
pnpm(process.cwd(), 'install', '--ignore-workspace', '--prefer-offline', '--lockfile=false', '--strict-peer-dependencies')
