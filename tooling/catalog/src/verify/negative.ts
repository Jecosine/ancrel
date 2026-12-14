import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tokenIndex } from '@ancrel/tokens'
import { assemble } from '../assemble.js'
import { loadDescriptors, readDescriptor } from '../descriptor.js'
import { extractApi } from '../extract/api.js'
import { extractTokenDependencies, readTokenGraph } from '../extract/tokens.js'
import type { ReleaseModel } from '../model.js'
import { projectMarkdown } from '../project/index.js'
import { json, releaseVersion } from '../publish/files.js'
import { publish } from '../publish/index.js'
import { validateSchema } from '../schemas.js'
import { checks } from './checks.js'
import { drift } from './drift.js'
import { repoRoot as root } from './serve.js'

const suite = join(root, 'tooling/catalog/fixtures/negative')
const read = (path: string) => readFile(path, 'utf8')
const readJson = async (file: string) => JSON.parse(await read(file))

async function reject(id: string, stage: string, reason: RegExp, run: () => Promise<unknown>) {
  await assert.rejects(run, reason, id + ' must fail in ' + stage + ' with ' + reason)
  console.log(id + ' passed (' + stage + ')')
}

async function mutate(file: string, edit: (input: string) => string, run: () => Promise<void>) {
  const original = await read(file)
  const changed = edit(original)
  assert.notEqual(changed, original, 'Fixture did not change ' + file)
  await writeFile(file, changed)
  try { await run() } finally { await writeFile(file, original) }
}

// Run the real --release CLI against a disposable repository containing one extracted descriptor.
async function pendingRights(dir: string) {
  const fixture = await readJson(join(suite, 'N20/rights.json'))
  const descriptorFile = 'catalog/items/' + fixture.id + '.json'
  const descriptor = await readJson(join(root, descriptorFile))
  const pkg = 'packages/frontend/' + descriptor.package.name.slice('@ancrel/'.length)
  for (const path of ['schemas', 'tooling/catalog/dist', 'tooling/catalog/package.json',
    'tooling/catalog/release.json', 'tooling/catalog/release.mjs',
    'packages/frontend/tokens/src', 'packages/frontend/tokens/dist', 'packages/frontend/tokens/package.json',
    pkg + '/dist', pkg + '/src', pkg + '/package.json', descriptor.docs,
    descriptorFile, ...descriptor.examples.map((e: { entry: string }) => e.entry)]) {
    await cp(join(root, path), join(dir, path), { recursive: true })
  }
  for (const path of [pkg, 'tooling/catalog']) {
    await symlink(join(root, path, 'node_modules'), join(dir, path, 'node_modules'), 'dir')
  }
  descriptor.provenance.rights = fixture.rights
  await writeFile(join(dir, descriptorFile), json(descriptor))
  const result = spawnSync(process.execPath, ['tooling/catalog/dist/publish/index.js', '--release'], {
    cwd: dir, encoding: 'utf8',
  })
  if (result.error) throw result.error
  assert.equal(result.status, 1, result.stdout + result.stderr)
  assert.match(result.stderr, /Error: PENDING provenance\.rights for fe\.safe-image\b/)
  console.log('N20 passed (registry:build --release exited 1 for PENDING rights)')
}

const temp = await mkdtemp(join(tmpdir(), 'ancrel-catalog-negative-'))
try {
  await publish(root, false, temp)
  await assemble(root, temp)
  const site = join(temp, 'site')
  const snapshot = join(site, 'v', releaseVersion())
  const model: ReleaseModel = await readJson(join(snapshot, 'model.json'))
  await drift(site)
  await checks(site, root, true)

  const duplicate = await readJson(join(suite, 'N10/duplicate.json'))
  const directory = join(temp, 'duplicates')
  await mkdir(directory)
  for (const name of ['first.json', 'second.json']) await cp(join(root, duplicate.descriptor), join(directory, name))
  await reject('N10', 'descriptor', /Duplicate catalog id: fe\.button/, () => loadDescriptors(root, directory))

  const ref = await readJson(join(suite, 'N11/api.json'))
  const component = await readDescriptor(join(root, 'catalog/items/' + ref.id + '.json'), root)
  assert(component.kind === 'react-component')
  await reject('N11', 'extract/api', /does not export SplitPane/, async () => {
    return extractApi(join(root, 'packages/frontend', component.package.name.slice('@ancrel/'.length)),
      { ...component.api, symbol: ref.symbol })
  })

  const graph = await readTokenGraph(join(root, 'packages/frontend/tokens'))
  const css = await read(join(suite, 'N12/unknown.css'))
  await reject('N12', 'extract/tokens', /Unknown CSS token --ac-sys-nonexistent/, async () =>
    extractTokenDependencies(css, tokenIndex, graph))

  const example = await readJson(join(suite, 'N13/example.json'))
  await mutate(join(snapshot, example.entry), source => source + example.append, () =>
    reject('N13', 'drift', /Example byte drift: examples\/fe\.button\/App\.tsx/, () => drift(site)))

  const mdx = await read(join(suite, 'N14/unregistered.mdx'))
  await reject('N14', 'project', /unregistered\.mdx:3: Unregistered MDX tag <Callout>/, () =>
    projectMarkdown(root, 'unregistered.mdx', mdx, model))

  const provenance = await readJson(join(suite, 'N16/provenance.json'))
  const item = await readJson(join(snapshot, 'registry', provenance.id + '.json'))
  item.provenance.commit = provenance.commit
  await reject('N16', 'item schema', /data\/provenance\/commit must match pattern .*40/, async () =>
    validateSchema('registry-item', item))

  const detail = await readJson(join(suite, 'N17/detail.json'))
  await mutate(join(snapshot, detail.path), input => input.replace(detail.from, detail.to), () =>
    reject('N17', 'checks', /SHA-256 mismatch: registry\/fe\.button\.json/, () => checks(site, root, true)))

  const mime = await readJson(join(suite, 'N18/mime.json'))
  await mutate(join(site, 'mime.json'), input => {
    const map = JSON.parse(input)
    delete map[mime.remove]
    return json(map)
  }, () => reject('N18', 'checks', /\.md MIME mismatch/, () => checks(site, root, true)))

  const link = await read(join(suite, 'N19/link.md'))
  await mutate(join(snapshot, 'raw/frontend/button.md'), md => md + '\n' + link, () =>
    reject('N19', 'checks', /cross-version link: \/v\/0\.0\.9\/raw\//, () => checks(site, root, true)))

  await pendingRights(join(temp, 'pending'))
} finally {
  await rm(temp, { recursive: true, force: true })
}
