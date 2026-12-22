import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resolveReleaseVersion } from '../../catalog/release.mjs'
import { runCli } from '../src/index.js'
import { hasRawColorOverride } from '../src/raw-color.js'
import { checkVersions } from '../src/versions.js'

const repo = resolve(import.meta.dirname, '../../..')
const release = resolveReleaseVersion()
const uiVersion: string = JSON.parse(await readFile(join(repo, 'packages/frontend/ui/package.json'), 'utf8')).version
const packageVersions = new Map([['@ancrel/ui', uiVersion]])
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
  await writeJson('package.json', { dependencies: { '@ancrel/ui': uiVersion } })
}
function binaryCheck(releaseDir = dir) {
  const check = spawnSync(process.execPath, [cli, 'check', '--strict', '--json', '--release-dir', releaseDir], {
    cwd: project, encoding: 'utf8',
  })
  expect(check.stderr).toBe('')
  const result = JSON.parse(check.stdout)
  expect(check.status).toBe(result.exitCode)
  return result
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
  expect(ids).toContain('fe.math')
  expect(ids).toContain('fe.nav-tree')
  const registry = JSON.parse(await readFile(join(dir, 'registry.json'), 'utf8'))
  expect(registry.release).toBe(release)
  expect(ids).toEqual(registry.items.map((item: { id: string }) => item.id))
  expect(ids).toEqual([...ids].sort())
  expect(source.verifiedSha256).toBe(true)
  const filtered = await run('list', '--layer', 'frontend', '--kind', 'react-component', '--tag', 'typescript', '--query', 'fe.button', ...dirArgs)
  expect(filtered.data.items).toMatchObject([{ id: 'fe.button', package: '@ancrel/ui', exportPath: '@ancrel/ui' }])
  expect((await run('list', '--layer', 'backend', ...dirArgs)).data.items).toMatchObject([
    { id: 'be.research-workflow' }, { id: 'be.rsi-evolution' }, { id: 'be.rsi-kernel' },
    { id: 'be.rsi-solver-starter' }, { id: 'be.rsi-studio-template' }, { id: 'be.task-runtime' },
  ])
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
it('checks the published UI version against a verified release online and offline', async () => {
  await setup()
  const http = await server()
  try {
    expect(await run('check', '--origin', http.baseUrl)).toMatchObject({ exitCode: 0, release, diagnostics: [] })
  } finally { await http.close() }
  expect(await run('check', '--offline')).toMatchObject({ exitCode: 0, release, diagnostics: [], source: { mode: 'cache' } })
})
it.each(['0.2.1', '0.3.0', '0.4.0', '0.5.0'])('rejects UI %s for the mixed-version release', async version => {
  await setup()
  await writeJson('package.json', { dependencies: { '@ancrel/ui': version } })
  expect(binaryCheck()).toMatchObject({ exitCode: 2, release, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
})
it('uses the release pin for packages absent from the index', async () => {
  await setup()
  await writeJson('package.json', { dependencies: { '@ancrel/extra': release } })
  expect(await run('check', ...dirArgs)).toMatchObject({ exitCode: 0, diagnostics: [] })
  await writeJson('package.json', { dependencies: { '@ancrel/extra': uiVersion } })
  expect(await run('check', ...dirArgs)).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
})
it('requires the selected release to match the project pin', async () => {
  await setup()
  await writeJson('.ancrel.json', { release: '0.2.0' })
  expect(await run('check', '--release', release, ...dirArgs)).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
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

it.each([
  'red', 'WHITE', 'Black', 'rebeccapurple', 'oklch(60% 0.20 30)', 'oklab(0.5 0.1 0.1)', 'lab(70% 10 20)',
  'lch(75% 50 10)', 'hwb(120 5% 10%)', 'color(display-p3 1 0 0)', 'color-mix(in srgb, transparent, red)',
  'color-mix(in oklab, var(--ac-fg-primary), var(--local))', 'var(--ac-fg-primary, PaleGreen)',
])('detects the authored color in %s', value => {
  expect(hasRawColorOverride('border-color', value)).toBe(true)
})
it.each([
  'var(--ac-fg-primary)', 'transparent', 'currentColor', 'inherit', 'initial', 'unset', 'revert', 'none', 'auto',
  'color-mix(in oklab, var(--ac-fg-primary) 30%, transparent)', 'light-dark(transparent, currentColor)',
  'oklch(var(--ac-l) var(--ac-c) var(--ac-h))', 'color(display-p3 var(--ac-r) var(--ac-g) var(--ac-b))',
  'url("#red")',
])('accepts the color expression %s', value => {
  expect(hasRawColorOverride('color', value)).toBe(false)
})
it('limits named colors to color-bearing declarations', () => {
  expect(hasRawColorOverride('animation-name', 'red')).toBe(false)
  expect(hasRawColorOverride('background', 'linear-gradient(transparent, rebeccapurple)')).toBe(true)
  expect(hasRawColorOverride('box-shadow', '0 0 1px white')).toBe(true)
})
const nestedMix = 'color-mix(in srgb, light-dark(var(--ac-sys-ink-primary), currentColor), transparent)'
it.each([
  [nestedMix, false],
  [nestedMix.replace('currentColor', 'red'), true],
  ['light-dark(color-mix(in srgb, transparent, currentColor), currentColor)', false],
  ['light-dark(color-mix(in srgb, transparent, #abc), currentColor)', true],
] as const)('checks nested color operands in %s', (value, raw) => {
  expect(hasRawColorOverride('color', value)).toBe(raw)
})
it.each(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'])(
  'treats %s with all missing channels as a literal color', fn => {
    const args = fn === 'color' ? 'srgb none none none' : 'none none none'
    expect(hasRawColorOverride('color', fn + '(' + args + ')')).toBe(true)
  })
it.each(['Canvas', 'CanvasText', 'Highlight', 'ButtonText', 'AccentColor'])('limits system color %s to forced colors', value => {
  expect(hasRawColorOverride('border-color', value)).toBe(true)
  expect(hasRawColorOverride('border-color', value, true)).toBe(false)
})
it.each([
  ['.ac-button { color: ' + nestedMix + ' }', 0],
  ['.ac-button { color: CanvasText }', 1],
  ['.ac-button { color: oklab(none none none) }', 1],
  ['@media (forced-colors: active) { .ac-button { color: CanvasText } }', 0],
  ['.ac-button { color: ' + nestedMix.replace('currentColor', 'oklch(none none none)') + ' }', 1],
  ['@media screen and (forced-colors: active) { .ac-button { color: Highlight } }', 0],
  ['@media not (forced-colors: active) { .ac-button { color: Highlight } }', 1],
  ['@media (forced-colors: active), print { .ac-button { color: Highlight } }', 1],
  ['@media (forced-colors: active) { .ac-button { color: white } }', 1],
] as const)('binary validates %s', async (css, code) => {
  await setup()
  await writeFile(join(project, 'app.css'), css)
  expect(binaryCheck()).toMatchObject({ exitCode: code, diagnostics: code ? [{ code: 'AC_RAW_COLOR_OVERRIDE' }] : [] })
})
it.each([
  ['red', 1], ['oklch(60% 0.20 30)', 1], ['var(--ac-sys-ink-primary)', 0], ['transparent', 0], ['currentColor', 0],
] as const)('built binary checks color: %s with exit %s', async (value, code) => {
  await setup()
  await writeFile(join(project, 'app.css'), '.ac-button { color: ' + value + ' }')
  expect(binaryCheck()).toMatchObject({ exitCode: code, diagnostics: code ? [{ code: 'AC_RAW_COLOR_OVERRIDE' }] : [] })
})
it('accepts --ac-fg-primary when declared in the verified catalog', async () => {
  await setup()
  const api = join(project, 'api/v1/catalog')
  const snapshot = join(api, 'r', release)
  await mkdir(snapshot, { recursive: true })
  async function emit(file: string, data: unknown) {
    const bytes = JSON.stringify(data)
    await writeFile(file, bytes)
    return createHash('sha256').update(bytes).digest('hex')
  }
  const files = {
    'index.json': await emit(join(snapshot, 'index.json'), { release, items: [{ id: 'fe.button', package: '@ancrel/ui', version: uiVersion }], packages: {} }),
    'tokens.json': await emit(join(snapshot, 'tokens.json'), { release, tokens: [{ cssVar: '--ac-fg-primary' }] }),
  }
  const digest = await emit(join(snapshot, 'manifest.json'), { release, files })
  await emit(join(api, 'releases.json'), { latest: release, releases: { [release]: digest } })
  await writeFile(join(project, 'app.css'), '.ac-button { color: var(--ac-fg-primary) }')
  expect(binaryCheck(project)).toMatchObject({ exitCode: 0, diagnostics: [] })
  expect(binaryCheck()).toMatchObject({ exitCode: 1, diagnostics: [{ code: 'AC_UNKNOWN_TOKEN' }] })
})
it.each([false, true])('rejects an optional dependency pin with installed package %s in library and binary', async installed => {
  await setup()
  const optional = (version: string) => writeJson('package.json', { optionalDependencies: { '@ancrel/ui': version } })
  if (installed) {
    await mkdir(join(project, 'node_modules/@ancrel/ui'), { recursive: true })
    await writeJson('node_modules/@ancrel/ui/package.json', { name: '@ancrel/ui', version: uiVersion })
  }
  await optional('0.1.0')
  await expect(checkVersions(project, { release }, packageVersions)).rejects.toMatchObject({ exitCode: 2, diagnostic: { code: 'AC_VERSION_MISMATCH' } })
  expect(binaryCheck()).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
  await optional(uiVersion)
  await expect(checkVersions(project, { release }, packageVersions)).resolves.toEqual(['@ancrel/ui'])
})
it.each(['manifest', 'installed', 'npm', 'pnpm'])('aligns peer declarations from %s in the library and binary', async source => {
  await setup()
  const name = '@ancrel/ui'
  async function declare(version: string) {
    const peerDependencies = { [name]: version }
    if (source === 'npm') {
      await writeJson('package-lock.json', { lockfileVersion: 3, packages: {
        '': { dependencies: { [name]: uiVersion }, peerDependencies }, ['node_modules/' + name]: { version: uiVersion },
      } })
    } else if (source === 'pnpm') {
      await writeJson('pnpm-lock.yaml', { importers: { '.': {
        dependencies: { [name]: { specifier: uiVersion, version: uiVersion } }, peerDependencies,
      } } })
    } else {
      await writeJson('package.json', { peerDependencies })
    }
  }
  if (source === 'installed') {
    await mkdir(join(project, 'node_modules', name), { recursive: true })
    await writeJson('node_modules/' + name + '/package.json', { name, version: uiVersion })
  }
  await declare('0.1.0')
  await expect(checkVersions(project, { release }, packageVersions)).rejects.toMatchObject({ exitCode: 2, diagnostic: { code: 'AC_VERSION_MISMATCH' } })
  expect(binaryCheck()).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
  await declare(uiVersion)
  await expect(checkVersions(project, { release }, packageVersions)).resolves.toEqual([name])
  expect(binaryCheck()).toMatchObject({ exitCode: 0, data: { packages: [name] } })
})
it.each(['pnpm-lock.yaml', 'package-lock.json'])('allows an exact uninstalled peer declared only in %s', async file => {
  await setup()
  await writeJson('package.json', {})
  const peerDependencies = { '@ancrel/ui': uiVersion }
  await writeJson(file, file.startsWith('pnpm') ? { importers: { '.': { peerDependencies } } } : { packages: { '': { peerDependencies } } })
  expect(binaryCheck()).toMatchObject({ exitCode: 0, data: { packages: ['@ancrel/ui'] } })
})
it('checks the resolved version of a pnpm peer alongside its declaration', async () => {
  await setup()
  await writeJson('pnpm-lock.yaml', { importers: { '.': { peerDependencies: { '@ancrel/ui': { specifier: uiVersion, version: '0.1.0' } } } } })
  expect(binaryCheck()).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
})
it.each(['pnpm-lock.yaml', 'package-lock.json'])('checks optional declarations and resolutions in %s', async file => {
  await setup()
  await writeJson('package.json', { optionalDependencies: { '@ancrel/ui': uiVersion } })
  async function lock(specifier: string, version: string) {
    const optionalDependencies = { '@ancrel/ui': specifier }
    // JSON flow syntax is valid YAML too.
    await writeJson(file, file === 'pnpm-lock.yaml'
      ? { importers: { '.': { optionalDependencies: { '@ancrel/ui': { specifier, version } } } } }
      : { packages: { '': { optionalDependencies }, 'node_modules/@ancrel/ui': { version, optional: true } } })
  }
  for (const [specifier, version] of [['0.1.0', uiVersion], [uiVersion, '0.1.0']]) {
    await lock(specifier, version)
    await expect(checkVersions(project, { release }, packageVersions)).rejects.toMatchObject({ exitCode: 2, diagnostic: { code: 'AC_VERSION_MISMATCH' } })
  }
  await lock(uiVersion, uiVersion)
  await expect(checkVersions(project, { release }, packageVersions)).resolves.toEqual(['@ancrel/ui'])
})
it('rejects missing and malformed configs, declared and installed drift before source errors', async () => {
  expect((await run('check')).diagnostics[0].code).toBe('AC_CONFIG_MISSING')
  await writeFile(join(project, '.ancrel.json'), '{')
  expect((await run('check')).diagnostics[0].code).toBe('AC_CONFIG_INVALID')
  await setup()
  await writeJson('package.json', { devDependencies: { '@ancrel/ui': '0.1.0' } })
  expect(await run('check', ...dirArgs)).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
  await setup()
  await mkdir(join(project, 'node_modules/@ancrel/ui'), { recursive: true })
  await writeJson('node_modules/@ancrel/ui/package.json', { name: '@ancrel/ui', version: '0.1.0' })
  expect((await run('check', ...dirArgs)).diagnostics[0].code).toBe('AC_VERSION_MISMATCH')
})
it.each(['pnpm-lock.yaml', 'package-lock.json'])('uses the active resolution in %s', async lock => {
  await setup()
  const file = join(project, lock)
  await writeFile(file, lock.startsWith('pnpm') ?
    "importers:\n  .:\n    dependencies:\n      '@ancrel/ui':\n        version: 0.1.0(react@19.1.1)\n" :
    JSON.stringify({ packages: { '': {}, 'node_modules/@ancrel/ui': { version: '0.1.0' } } }))
  expect(await run('check', ...dirArgs)).toMatchObject({ exitCode: 2, diagnostics: [{ code: 'AC_VERSION_MISMATCH' }] })
  await writeFile(file, (await readFile(file, 'utf8')).replace('0.1.0', uiVersion))
  expect((await run('check', ...dirArgs)).exitCode).toBe(0)
})
