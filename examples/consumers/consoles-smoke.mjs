import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '../..')
const ignored = new Set(['node_modules', '.packages', 'dist', '.turbo', 'pnpm-lock.yaml'])
const read = file => JSON.parse(readFileSync(file, 'utf8'))

export function smokeConsoles(tarballs) {
  for (const name of ['be.rsi-studio-template', 'be.rsi-solver-starter']) {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), name + '-')))
    try {
      cpSync(join(root, 'examples', name, 'console'), cwd, {
        recursive: true, filter: path => !ignored.has(basename(path)) && !path.endsWith('.tgz'),
      })
      const env = { ...process.env, ANCREL_ROOT: root }
      if (tarballs) env.ANCREL_TARBALL_DIR = tarballs
      else delete env.ANCREL_TARBALL_DIR
      execFileSync('sh', ['install.sh'], { cwd, env, stdio: 'inherit' })
      const installed = new Map()
      for (const slug of ['tokens', 'ui', 'workspace', 'client-core']) {
        const { name, version } = read(join(root, 'packages/frontend', slug, 'package.json'))
        const file = realpathSync(join(cwd, 'node_modules', name, 'package.json'))
        assert.ok(file.startsWith(cwd + sep), 'External package ' + name)
        assert.equal(read(file).name, name)
        assert.equal(read(file).version, version)
        installed.set(name, file)
      }
      // Walk dependencies and peers too. Matching version strings alone can hide duplicate copies.
      for (const file of installed.values()) {
        const pkg = read(file)
        for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
          if (!dep.startsWith('@ancrel/')) continue
          const entry = createRequire(file).resolve.paths(dep).find(base => existsSync(join(base, dep, 'package.json')))
          assert.ok(entry, 'Missing ' + dep + ' for ' + pkg.name)
          assert.equal(realpathSync(join(entry, dep, 'package.json')), installed.get(dep))
        }
      }
      execFileSync('pnpm', ['build'], { cwd, stdio: 'inherit' })
      console.log(name, 'clean install and build passed')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) smokeConsoles()
