import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import picomatch from 'picomatch'

const owners = JSON.parse(readFileSync(new URL('./ownership.json', import.meta.url), 'utf8'))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

function defaultBase() {
  for (const ref of ['origin/wave1a', 'wave1a', 'origin/main', 'main']) {
    try {
      return git('rev-parse', '--verify', `${ref}^{commit}`).trim()
    } catch {
      /* A local worktree may have no remote tracking branches. */
    }
  }
  throw new Error('Supply --base <ref> when no integration branch is available.')
}

function check() {
  const { values, positionals } = parseArgs({ options: { base: { type: 'string' } }, allowPositionals: true })
  const [worker] = positionals
  if (positionals.length !== 1 || !Object.hasOwn(owners, worker)) {
    throw new Error(`Usage: pnpm check:ownership <${Object.keys(owners).join('|')}> [--base <ref>]`)
  }
  const tip = git(
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${values.base ?? defaultBase()}^{commit}`,
  ).trim()
  const base = git('merge-base', tip, 'HEAD').trim()
  const diff = (...revisions) => git('diff', '--name-only', '--no-renames', '-z', ...revisions, '--')
  const files = new Set([
    ...diff(base, 'HEAD').split('\0'),
    ...diff('--cached').split('\0'),
    ...diff().split('\0'),
    ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ])
  files.delete('')
  files.delete('pnpm-lock.yaml')
  const patterns = owners[worker]
  const matches = (patterns) => picomatch(patterns, { dot: true, nonegate: true })
  const allowed = matches(patterns.filter((p) => !p.startsWith('!')))
  const denied = matches(patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1)))
  const violations = [...files].filter((file) => !allowed(file) || denied(file)).sort()
  if (violations.length) throw new Error(`${worker}: outside ownership:\n${violations.join('\n')}`)
  console.log(`${worker}: ${files.size} changed paths within ownership`)
}

try {
  check()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
