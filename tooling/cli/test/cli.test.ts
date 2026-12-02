import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runCli } from '../src/index.js'

const repo = resolve(import.meta.dirname, '../../..')
const release = '0.2.0'
const dir = join(repo, '.release', release)
const cli = join(repo, 'tooling/cli/dist/bin.js')
const dirArgs = ['--release-dir', dir]
const exec = promisify(execFile)
let project: string
let cache: string
beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'ancrel-cli-'))
  cache = join(project, '.cache')
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(project, { recursive: true, force: true })
})
async function run(...args: string[]) {
  let output = ''
  const code = await runCli([...args, '--cache-dir', cache, '--json'], {
    cwd: project, env: {}, stdout: { write: s => { output += s } }, stderr: { write: s => { throw new Error(s) } },
  })
  const body = JSON.parse(output)
  expect(body.schemaVersion).toBe('ancrel.cli.v1')
  expect(body.exitCode).toBe(code)
  expect(body.ok).toBe(code === 0)
  return body
}
const writeJson = (file: string, value: unknown) => writeFile(join(project, file), JSON.stringify(value))
async function setup() {
  await writeJson('.ancrel.json', { release })
  await writeJson('package.json', { dependencies: { '@ancrel/ui': release } })
}
async function server() {
  const { serve } = await import(pathToFileURL(join(repo, 'tooling/catalog/dist/verify/serve.js')).href)
  return serve(dir) as Promise<{ baseUrl: string; close(): Promise<void> }>
}

it.each([['-v', 'version'], ['--version', 'version'], ['-h', 'help'], ['--help', 'help']])('%s works before discovery', async (arg, key) => {
  expect((await run(arg)).data[key]).toBeTruthy()
})
it.each([['show'], ['list', '--bogus'], ['list', '--theme', 'dark'], ['tokens', '--density', 'dense'], ['wat']])(
  'rejects invalid usage %s', async (...args) => expect((await run(...args)).exitCode).toBe(1))

it('lists the published IDs and applies all filters', async () => {
  const { data, source } = await run('list', ...dirArgs)
  const ids = data.items.map((i: { id: string }) => i.id)
  expect(ids).toHaveLength(32)
  expect(ids).toEqual([...ids].sort())
  expect(source.verifiedSha256).toBe(true)
  const filtered = await run('list', '--layer', 'frontend', '--kind', 'react-component', '--tag', 'typescript', '--query', 'fe.button', ...dirArgs)
  expect(filtered.data.items).toMatchObject([{ id: 'fe.button', package: '@ancrel/ui', exportPath: '@ancrel/ui' }])
  expect((await run('list', '--layer', 'backend', ...dirArgs)).data.items).toEqual([])
})
it('shows the API, token and example contracts and suggests nearby IDs', async () => {
  const { data } = await run('show', 'fe.button', ...dirArgs)
  expect(data.api.props.length).toBeGreaterThan(0)
  expect(data.declaration).toContain('Button')
  expect(data.peerDependencies.react).toBeTruthy()
  expect(data.provenance.mode).toBeTruthy()
  expect((await run('show', 'fe.button', '--section', 'examples', ...dirArgs)).data).toEqual({
    id: data.id, package: data.package, examples: data.examples,
  })
  const result = await run('show', 'fe.buttn', ...dirArgs)
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics[0]).toMatchObject({ code: 'AC_ITEM_NOT_FOUND' })
  expect(result.diagnostics[0].suggestions[0]).toBe('fe.button')
})
it.each(['comp.drawer', '--ac-comp-drawer'])('filters token paths and CSS names with prefix %s', async prefix => {
  const result = await run('tokens', prefix, '--theme', 'light', '--density', 'compact', ...dirArgs)
  expect(result.data.tokens.length).toBeGreaterThan(0)
  for (const token of result.data.tokens) {
    expect(token.cssVar).toMatch(/^--ac-comp-drawer/)
    expect(Object.keys(token.values)).toEqual(['light/compact'])
  }
})
it('checks directory integrity before parsing', async () => {
  await cp(join(dir, 'api/v1/catalog'), join(project, 'api/v1/catalog'), { recursive: true })
  await writeFile(join(project, 'api/v1/catalog/r', release, 'tokens.json'), '{}')
  expect(await run('list', '--release-dir', project)).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_CATALOG_INTEGRITY_FAILED' }] })
})
it('populates the cache through the built binary, merges concurrent shows, and verifies offline reads', async () => {
  const http = await server()
  const network = ['--origin', http.baseUrl, '--cache-dir', cache, '--json']
  try {
    const results = await Promise.all(['fe.button', 'fe.drawer'].map(id => exec(process.execPath, [cli, 'show', id, ...network], { cwd: project })))
    for (const { stdout } of results) expect(JSON.parse(stdout).source).toMatchObject({ mode: 'http', verifiedSha256: true })
  } finally { await http.close() }
  const fallback = await run('show', 'fe.button', '--origin', http.baseUrl)
  expect(fallback).toMatchObject({ exitCode: 0, source: { mode: 'cache' }, diagnostics: [{ severity: 'warning' }] })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const id of ['fe.button', 'fe.drawer']) expect(await run('show', id, '--offline', '--origin', http.baseUrl)).toMatchObject({
    exitCode: 0, source: { mode: 'cache', verifiedSha256: true }, diagnostics: [], data: { id },
  })
  expect((await run('show', 'fe.disclosure', '--offline')).diagnostics[0].code).toBe('AC_CACHE_MISSING')
  await writeFile(join(cache, 'snapshots', release, 'items/fe.button.json'), '{}')
  expect(await run('show', 'fe.button', '--offline')).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_CACHE_INTEGRITY_FAILED' }] })
  expect(await run('list', '--offline')).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_CACHE_INTEGRITY_FAILED' }] })
  expect(fetch).not.toHaveBeenCalled()
})
it('reports an absent offline cache', async () => {
  expect(await run('list', '--offline')).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_CACHE_MISSING' }] })
})
it.each(['vite-tw3-react18', 'next-tw4-react19'])('checks a copy of the %s consumer with the built CLI', async fixture => {
  await cp(join(repo, 'examples/consumers', fixture), project, { recursive: true, filter: path => !['node_modules', '.next', 'out', 'dist'].includes(basename(path)) })
  await writeJson('.ancrel.json', { release })
  const { stdout } = await exec(process.execPath, [cli, 'check', '--project', project, '--json', ...dirArgs], { cwd: project })
  expect(JSON.parse(stdout)).toMatchObject({ ok: true, diagnostics: [], source: { mode: 'dir' } })
})
it('locates static, dynamic, require and CSS imports, ignores comments and excludes configured paths', async () => {
  await setup()
  await writeJson('.ancrel.json', { release, ignore: ['generated/**'] })
  await mkdir(join(project, 'generated'))
  await writeFile(join(project, 'generated/a.css'), '.x{color:var(--ac-no-such)}')
  await writeFile(join(project, 'App.tsx'), [
    '// import "@ancrel/ui/src/missing"', 'export {Button} from "@ancrel/ui/src/button"',
    'void import("@ancrel/ui/dist/index")', 'require("@ancrel/ui/private")',
  ].join('\n'))
  await writeFile(join(project, 'app.css'), '@import "@ancrel/ui/private.css";\n.x{color:var(--ac-missing)}')
  const result = await run('check', ...dirArgs)
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics.map((d: { file: string; line: number; code: string }) => [d.file, d.line, d.code])).toEqual([
    ['App.tsx', 2, 'AC_DEEP_IMPORT'], ['App.tsx', 3, 'AC_DEEP_IMPORT'], ['App.tsx', 4, 'AC_DEEP_IMPORT'],
    ['app.css', 1, 'AC_DEEP_IMPORT'], ['app.css', 2, 'AC_UNKNOWN_TOKEN'],
  ])
})
it('promotes raw colors on component selectors under strict', async () => {
  await setup()
  await writeFile(join(project, 'colors.css'), '.other {color: #abc}\n@media screen { [data-ac="Button"] {color: rgb(1 2 3)} }')
  for (const strict of [false, true]) expect(await run('check', ...dirArgs, ...strict ? ['--strict'] : [])).toMatchObject({
    exitCode: Number(strict), diagnostics: [{ code: 'AC_RAW_COLOR_OVERRIDE', severity: strict ? 'error' : 'warning', line: 2 }],
  })
})
it('rejects missing and malformed configs, declared and installed drift before source errors', async () => {
  expect((await run('check')).diagnostics[0].code).toBe('AC_CONFIG_MISSING')
  await writeFile(join(project, '.ancrel.json'), '{')
  expect((await run('check')).diagnostics[0].code).toBe('AC_CONFIG_INVALID')
  await setup()
  await writeJson('package.json', { devDependencies: { '@ancrel/ui': '0.1.0' } })
  expect(await run('check')).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
  await setup()
  await mkdir(join(project, 'node_modules/@ancrel/ui'), { recursive: true })
  await writeJson('node_modules/@ancrel/ui/package.json', { name: '@ancrel/ui', version: '0.1.0' })
  expect((await run('check')).diagnostics[0].code).toBe('AC_VERSION_MISMATCH')
})
it.each(['pnpm-lock.yaml', 'package-lock.json'])('uses the active resolution in %s', async lock => {
  await setup()
  const file = join(project, lock)
  await writeFile(file, lock.startsWith('pnpm') ?
    "importers:\n  .:\n    dependencies:\n      '@ancrel/ui':\n        version: 0.1.0(react@19.1.1)\n" :
    JSON.stringify({ packages: { '': {}, 'node_modules/@ancrel/ui': { version: '0.1.0' } } }))
  expect(await run('check')).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
  await writeFile(file, (await readFile(file, 'utf8')).replace('0.1.0', release))
  expect((await run('check', ...dirArgs)).exitCode).toBe(0)
})
