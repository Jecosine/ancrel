import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { getConfig, validOrigin } from './config.js'
import { CliError, compare, fail, formatEnvelope, usage, versionPattern } from './contract.js'
import type { CliEnvelope, CliExitCode } from './contract.js'
import { loadSnapshot } from './snapshot.js'

export { formatEnvelope } from './contract.js'
export type { CliDiagnostic, CliEnvelope, CliExitCode, CliSourceInfo } from './contract.js'

const version: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const help = [
  'ancrel — inspect a release catalog or check a consumer project',
  '  ancrel list [--layer frontend|backend] [--kind KIND] [--tag TAG] [--query TEXT]',
  '  ancrel show ID [--section api|tokens|examples|all]',
  '  ancrel tokens [PREFIX] [--theme dark|light] [--density compact|comfortable]',
  '  ancrel check [--project DIR] [--strict]',
  '  Global: --json  --release VERSION|latest  --origin URL  --release-dir DIR  --cache-dir DIR  --offline',
  '          --help, -h  --version, -v',
].join('\n')
const options = {
  help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' }, json: { type: 'boolean' },
  release: { type: 'string' }, origin: { type: 'string' }, 'release-dir': { type: 'string' }, 'cache-dir': { type: 'string' },
  offline: { type: 'boolean' }, layer: { type: 'string' }, kind: { type: 'string' }, tag: { type: 'string' },
  query: { type: 'string' }, section: { type: 'string' }, theme: { type: 'string' }, density: { type: 'string' },
  project: { type: 'string' }, strict: { type: 'boolean' },
} as const
const flags: Record<string, string[]> = { list: ['layer', 'kind', 'tag', 'query'], show: ['section'],
  tokens: ['theme', 'density'], check: ['project', 'strict'] }
function parse(argv: string[]) {
  try {
    // CSS variable prefixes are positional arguments even though their names begin with "--".
    const placeholder = '\0css-prefix:'
    const args = argv.map(arg => arg.startsWith('--ac-') ? placeholder + arg : arg)
    const parsed = parseArgs({ args, options, allowPositionals: true })
    parsed.positionals = parsed.positionals.map(arg => arg.startsWith(placeholder) ? arg.slice(placeholder.length) : arg)
    return parsed
  }
  catch (err) { return usage((err as Error).message) }
}
function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j] + 1, row[j - 1] + 1,
      prev[j - 1] + Number(a[i - 1] !== b[j - 1])))
    prev = row
  }
  return prev[b.length]
}
export interface CliIO {
  cwd?: string
  env?: Record<string, string | undefined>
  stdout?: { write(text: string): unknown }
  stderr?: { write(text: string): unknown }
}
function tree(value: unknown, depth = 0): string {
  if (!value || typeof value !== 'object') return String(value)
  const pad = '  '.repeat(depth)
  return Object.entries(value).map(([key, part]) => {
    const label = Array.isArray(value) ? '-' : key
    return pad + label + (part && typeof part === 'object' ? '\n' + tree(part, depth + 1) : '  ' + String(part))
  }).join('\n')
}

/** Resolve argv without process.exit. Writes one result and returns its exit code. */
export async function runCli(argv: readonly string[], io: CliIO = {}): Promise<CliExitCode> {
  const cwd = resolve(io.cwd ?? process.cwd())
  const env = io.env ?? process.env
  const json = argv.includes('--json')
  const result: CliEnvelope = { schemaVersion: 'ancrel.cli.v1', ok: true, command: argv.find(a => Object.hasOwn(flags, a)) ?? 'ancrel', release: null,
    source: null, data: null, diagnostics: [], exitCode: 0 }
  let human = ''
  try {
    const { values: v, positionals: [command, ...args] } = parse([...argv])
    result.command = command ?? (v.version ? 'version' : 'help')
    if (command && !Object.hasOwn(flags, command)) usage('Unknown command: ' + command)
    if (command) for (const flag of Object.keys(v)) {
      if (Object.values(flags).flat().includes(flag) && !flags[command].includes(flag)) usage('--' + flag + ' does not apply to ' + command)
    }
    if (v.help || v.version || !command) {
      if (!command && !v.version && !v.help && argv.some(a => a !== '--json')) usage('Select a subcommand.')
      human = v.version && !v.help ? version : help
      result.data = v.version && !v.help ? { version } : { help }
    } else {
      if (command === 'show' ? args.length !== 1 : args.length > Number(command === 'tokens')) usage('Invalid arguments for ' + command)
      for (const [key, allowed] of Object.entries({ layer: ['frontend', 'backend'], section: ['api', 'tokens', 'examples', 'all'],
        theme: ['dark', 'light'], density: ['compact', 'comfortable'] }) as [keyof typeof v, string[]][]) {
        if (v[key] !== undefined && !allowed.includes(String(v[key]))) usage('Unknown --' + key + ': ' + v[key])
      }
      const project = resolve(cwd, v.project ?? '.')
      const config = await getConfig(project, command === 'check')
      const release = v.release ?? env.ANCREL_RELEASE ?? config?.release ?? 'latest'
      if (release !== 'latest' && !versionPattern.test(release)) usage('Expected an exact --release or latest.')
      if (command === 'check' && release !== config?.release) fail('AC_VERSION_MISMATCH', 'Selected release differs from the project pin.')
      const origin = v.origin ?? env.ANCREL_ORIGIN ?? config?.origin
      if (origin !== undefined && !validOrigin(origin)) usage('Expected an HTTP(S) --origin.')
      const dir = v['release-dir'] ?? env.ANCREL_RELEASE_DIR
      result.release = release
      const snapshot = await loadSnapshot({ release, origin: origin && new URL(origin).origin, dir: dir && resolve(cwd, dir),
        cache: resolve(cwd, v['cache-dir'] ?? env.ANCREL_CACHE_DIR ?? join(homedir(), '.cache/ancrel')),
        offline: !!v.offline, item: command === 'show' ? args[0] : undefined, checkPackages: command === 'check' }, result.diagnostics)
      result.source = snapshot.source
      result.release = snapshot.release
      const { index, tokens, detail } = snapshot
      if (command === 'list') {
        const query = (v.query ?? '').toLowerCase()
        const items = index.items.filter(i => (!v.layer || i.layer === v.layer) && (!v.kind || i.kind === v.kind) &&
          (!v.tag || i.tags.includes(v.tag)) && [i.id, i.summary, i.package, i.exportPath, ...i.tags].join(' ').toLowerCase().includes(query))
          .sort((a, b) => compare(a.id, b.id)).map(({ sha256: _hash, ...item }) => item)
        result.data = { items }
        human = ['ID  PACKAGE  LAYER  KIND  STATUS  EXPORT  SUMMARY', ...items.map(i =>
          [i.id, i.package, i.layer, i.kind, i.status, i.exportPath, i.summary].join('  ')), items.length + ' items'].join('\n')
      } else if (command === 'show') {
        if (!detail) {
          const wanted = args[0].slice(0, 256)
          const suggestions = index.items.map(i => ({ id: i.id, score: distance(wanted, i.id) }))
            .sort((a, b) => a.score - b.score || compare(a.id, b.id)).slice(0, 3).map(i => i.id)
          throw new CliError(1, { code: 'AC_ITEM_NOT_FOUND', severity: 'error', message: 'Unknown item ' + args[0],
            suggestions, hint: 'Closest IDs: ' + suggestions.join(', ') })
        }
        const sections: Record<string, string[]> = { api: ['api', 'exportPath', 'declaration', 'peerDependencies'],
          tokens: ['tokenDependencies'], examples: ['examples'] }
        result.data = v.section && v.section !== 'all' ? Object.fromEntries(['id', 'package', ...sections[v.section]]
          .filter(key => Object.hasOwn(detail, key)).map(key => [key, detail[key]])) : detail
        if (!json) human = tree(result.data)
      } else if (command === 'tokens') {
        const prefix = args[0] ?? ''
        const rows = tokens.filter(t => t.id.startsWith(prefix) || t.cssVar.startsWith(prefix)).map(t =>
          ({ ...t, values: Object.fromEntries(Object.entries(t.values).filter(([context]) => {
            const [theme, density] = context.split('/')
            return (!v.theme || theme === v.theme) && (!v.density || density === v.density)
          })) })).sort((a, b) => compare(a.id, b.id))
        result.data = { tokens: rows }
        human = rows.map(t => [t.id, t.cssVar, t.type, ...Object.entries(t.values).map(([k, value]) => k + '=' + value)].join('  ')).join('\n') || '0 tokens'
      } else {
        const packages = await (await import('./versions.js')).checkVersions(project, config!, snapshot.packageVersions)
        const checked = await (await import('./check.js')).scan(project, index, tokens, config?.ignore ?? [], !!v.strict)
        result.data = { project, packages, files: checked.files }
        result.diagnostics.push(...checked.diagnostics)
        if (checked.diagnostics.some(d => d.severity === 'error')) result.exitCode = 1
        human = 'Checked ' + checked.files + ' source files against release ' + snapshot.release + '.'
      }
    }
  } catch (err) {
    const error = err instanceof CliError ? err : new CliError(2, { severity: 'error', code: 'AC_CATALOG_UNAVAILABLE',
      message: (err as Error).message, hint: 'Check the project and snapshot paths or fetch a verified release.' })
    result.exitCode = error.exitCode
    result.diagnostics.push(error.diagnostic)
  }
  result.ok = result.exitCode === 0
  const stdout = io.stdout ?? process.stdout
  if (json) stdout.write(formatEnvelope(result))
  else {
    if (human) stdout.write(human + '\n')
    for (const d of result.diagnostics) (io.stderr ?? process.stderr).write(
      [d.file && d.file + (d.line ? ':' + d.line : ''), d.severity, d.code, d.message, d.hint].filter(Boolean).join('  ') + '\n')
  }
  return result.exitCode
}
