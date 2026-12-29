import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { fixture, packArtifacts, pnpm, prepareConsumer, readJson, release, root, writeJson } from './prepare.mjs'

const temp = await realpath(await mkdtemp(join(tmpdir(), 'ancrel-agent-smoke-')))
const site = join(temp, 'site')
const artifacts = join(temp, 'artifacts')
const catalog = '../../../../tooling/catalog/dist/'
const candidate = release + '-rc.1'

async function implement(directory) {
  const source = join(directory, 'src')
  for (const file of ['App.tsx', 'main.tsx', 'index.css']) {
    assert.doesNotMatch(await readFile(join(source, file), 'utf8'), /@ancrel\//, 'Expected blank consumer')
  }
  await cp(join(fixture, 'replay/task/App.tsx.template'), join(source, 'App.tsx'))
  const main = join(source, 'main.tsx')
  const styles = ['@ancrel/tokens/css', '@ancrel/tokens/css/compat-dark-class.css', '@ancrel/ui/styles.unlayered.css',
    '@ancrel/workspace/styles.unlayered.css']
  await writeFile(main, styles.map(path => "import '" + path + "'\n").join('') + await readFile(main, 'utf8'))
  await mkdir(join(directory, 'tests'))
  await cp(join(fixture, 'replay/task/App.test.tsx.template'), join(directory, 'tests/App.test.tsx'))
}

function checkReport(report, skill, { reason, id, snapshot, evidence }) {
  const template = skill.match(/```text\n([\s\S]+?)\n```/)[1]
  const fields = text => text.trim().split('\n').map(line => line.split(':')[0])
  assert.deepEqual(fields(report), fields(template))
  for (const line of ['Reason: ' + reason, 'Requested capability or item ID: ' + id,
    'Snapshot: ' + snapshot, 'Evidence: ' + evidence]) assert.ok(report.split('\n').includes(line), line)
  console.log(report.trim())
}

async function installOlderUi(directory) {
  // Make a real local tarball and let pnpm regenerate the active importer.
  const stage = join(temp, 'older-ui')
  await mkdir(stage)
  const installed = join(directory, 'node_modules/@ancrel/ui')
  await cp(join(installed, 'dist'), join(stage, 'dist'), { recursive: true })
  await writeJson(join(stage, 'package.json'), { ...await readJson(join(installed, 'package.json')), version: '0.0.9' })
  pnpm(stage, 'pack', '--pack-destination', join(directory, 'artifacts'))
  const manifest = await readJson(join(directory, 'package.json'))
  delete manifest.pnpm.overrides['@ancrel/ui@' + manifest.dependencies['@ancrel/ui']]
  manifest.dependencies['@ancrel/ui'] = '0.0.9'
  manifest.pnpm.overrides['@ancrel/ui@0.0.9'] = 'file:artifacts/ancrel-ui-0.0.9.tgz'
  await writeJson(join(directory, 'package.json'), manifest)
  pnpm(directory, 'install', '--ignore-workspace', '--offline', '--no-frozen-lockfile', '--strict-peer-dependencies')
}

async function run() {
  process.env.ANCREL_RELEASE = release
  await packArtifacts(artifacts)
  pnpm(root, '--filter', '@ancrel/catalog', 'build')
  // Import compiled tooling after the build so this entry point works on a fresh checkout.
  const { assemble } = await import(catalog + 'assemble.js')
  const { publish } = await import(catalog + 'publish/index.js')
  const { digest, files, mime } = await import(catalog + 'publish/files.js')
  const { compileSchemas } = await import(catalog + 'schemas.js')
  const { serve } = await import(catalog + 'verify/serve.js')
  const { capability, discover, discoverBackend, Gap, readContext, snapshotClient } = await import('./protocol.mjs')
  // Bind the origin before generating the first immutable snapshot for this replay.
  await mkdir(site)
  await writeJson(join(site, 'mime.json'), mime)
  const server = await serve(site, 0)
  try {
    process.env.ANCREL_ORIGIN = server.baseUrl
    const schemaDir = join(site, 'v', release, 'schemas')
    const stable = join(site, 'v', release)
    const skill = await readFile(join(fixture, '.agents/skills/ancrel/SKILL.md'), 'utf8')
    async function promote(version, build) {
      process.env.ANCREL_RELEASE = version
      if (build) await publish(root, true, temp)
      await assemble(root, temp)
      const aliasUrl = server.baseUrl + '/registry.json'
      console.log('GET', aliasUrl)
      const response = await fetch(aliasUrl, { redirect: 'error' })
      assert.equal(response.status, 200)
      const alias = Buffer.from(await response.arrayBuffer())
      assert.deepEqual(alias, await readFile(join(site, 'v', version, 'registry.json')))
      assert.equal(JSON.parse(alias).baseUrl, server.baseUrl + '/v/' + version + '/')
      const index = JSON.parse(alias)
      assert.equal(index.release, version)
      assert.equal(index.items.filter(item => item.layer === 'frontend').length, 57)
      for (const id of ['fe.flow', 'fe.region-overlay', 'fe.work-dispatch-tree', 'fe.collapsible-split', 'fe.scope-policy-matrix', 'fe.layout', 'fe.bottom-sheet', 'fe.chip-bar', 'fe.showcase-stage', 'fe.domain-bar', 'fe.model-picker', 'fe.provider-manager', 'fe.provider-config-form', 'fe.provider-connection-tester', 'fe.model-role-matrix']) assert.ok(index.items.some(item => item.id === id))
      assert.equal(index.items.filter(item => item.layer === 'backend').length, 6)
      assert.deepEqual(new Set(index.items.map(item => item.package)), new Set([
        '@ancrel/tokens', '@ancrel/ui', '@ancrel/workspace', '@ancrel/client-core', '@ancrel/math', '@ancrel/flow',
        'ancrel-task-runtime', 'ancrel-rsi-kernel', 'ancrel-rsi-evolution', 'ancrel-research-workflow', 'ancrel-rsi-studio-template', 'ancrel-rsi-solver-starter',
      ]))
      console.log('Root registry alias', version, 'SHA-256', digest(alias))
      return digest(alias)
    }
    async function pass(directory) {
      await prepareConsumer(directory, artifacts, server.baseUrl)
      const context = await readContext(directory)
      const validate = compileSchemas(pathToFileURL(schemaDir + '/'))
      const discovery = await discover(context, validate)
      const backend = await discoverBackend(context, validate)
      const paths = ['llms.txt', 'registry.json', 'registry/fe.status-badge.json',
        'raw/frontend/status-badge.md', 'examples/fe.status-badge/App.tsx']
      assert.deepEqual(discovery.requests, paths.map(path => context.snapshot + path))
      console.log('Discovery:', discovery.requests.length, 'requests, 0 HTML')
      await implement(directory)
      for (const check of ['typecheck', 'lint', 'build', 'test']) pnpm(directory, 'run', check)
      const dist = join(directory, 'dist')
      const build = {}
      for (const file of await files(dist)) build[file] = digest(await readFile(join(dist, file)))
      return { discovery, backend, build, versions: context.versions }
    }

    // Publish with the bound origin so absolute links and baseUrl are really followed over HTTP.
    const stableAlias = await promote(release, true)
    assert.equal(skill, await readFile(join(stable, 'skills/ancrel/SKILL.md'), 'utf8'))
    const manifest = await readFile(join(stable, 'release.json'))
    const first = join(temp, 'before')
    const before = await pass(first)
    const missing = await readContext(first, 'fe.nonexistent')
    const requests = [...before.discovery.requests]
    await assert.rejects(snapshotClient(missing, requests)('registry/' + missing.id + '.json', 'application/json'), error => {
      assert.ok(error instanceof Gap)
      checkReport(error.message, skill, { ...missing, reason: 'no matching item',
        evidence: 'GET /v/' + release + '/registry/' + missing.id + '.json returned HTTP 404' })
      return true
    })
    assert.equal(requests.length, 6)
    await installOlderUi(first)
    await assert.rejects(promisify(execFile)(process.execPath, [join(import.meta.dirname, 'protocol.mjs'), first, schemaDir]), error => {
      assert.equal(error.code, 2)
      assert.equal(error.stdout, '', 'Version mismatch must stop before discovery')
      assert.match(error.stderr, /Installed versions: .*@ancrel\/ui@0\.0\.9/)
      checkReport(error.stderr, skill, { ...missing, id: capability, reason: 'release/lockfile mismatch',
        evidence: '@ancrel/ui lockfile 0.0.9, configured package ' + before.versions['@ancrel/ui'] })
      console.log('Version mismatch exit', error.code, '(0 requests)')
      return true
    })

    const rcAlias = await promote(candidate, true)
    assert.notEqual(rcAlias, stableAlias)
    assert.deepEqual(await readFile(join(stable, 'release.json')), manifest)
    assert.equal(await promote(release, false), stableAlias)
    assert.equal(digest(await readFile(join(site, 'v', candidate, 'registry.json'))), rcAlias)
    assert.deepEqual(await pass(join(temp, 'after')), before)
    console.log('Rollback passed: identical discovery, installed versions and production build digests.', before.build)
  } finally {
    await server.close()
  }
}

try {
  await run()
} finally {
  await rm(temp, { recursive: true, force: true })
}
