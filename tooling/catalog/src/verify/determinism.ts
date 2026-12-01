import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { assemble } from '../assemble.js'
import { digest, files, isMain } from '../publish/files.js'
import { publish } from '../publish/index.js'
import { repoRoot } from './serve.js'

async function hashes(site: string) {
  const result = new Map<string, string>()
  for (const file of await files(site)) result.set(file, digest(await readFile(join(site, file))))
  return result
}

async function cleanCheckout(root: string, checkout: string, commit: string) {
  const git = (args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'inherit' })
  git(['worktree', 'add', '--detach', checkout, commit])
  try {
    const pnpm = (args: string[]) => execFileSync('pnpm', args, { cwd: checkout, stdio: 'inherit' })
    pnpm(['install', '--frozen-lockfile'])
    pnpm(['exec', 'turbo', 'run', 'registry:build', '--force'])
    pnpm(['--filter', '@ancrel/docs', 'docs:build'])
    pnpm(['--filter', '@ancrel/catalog', 'release:assemble'])
    return await hashes(join(checkout, '.release/site'))
  } finally {
    git(['worktree', 'remove', '--force', checkout])
  }
}

export async function determinism(fullClean = false, root = repoRoot) {
  const temp = await mkdtemp(join(tmpdir(), 'ancrel-double-build-'))
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  try {
    async function build(name: string) {
      const out = join(temp, name)
      if (fullClean) return cleanCheckout(root, out, commit)
      await publish(root, false, out)
      await assemble(root, out)
      return hashes(join(out, 'site'))
    }
    const first = await build('first')
    const second = await build('second')
    const diff = Array.from(new Set([...first.keys(), ...second.keys()]))
      .filter(path => first.get(path) !== second.get(path)).sort()
    if (diff.length) throw new Error('Release builds differ:\n' + diff.map(path => {
      const change = !first.has(path) ? 'added' : !second.has(path) ? 'removed' : 'changed'
      return change + ' ' + path
    }).join('\n'))
    console.log('Reproducible release: ' + first.size + ' identical file paths and SHA-256 digests')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { 'full-clean': { type: 'boolean' } } })
  await determinism(values['full-clean'])
}
