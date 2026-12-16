import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { sourceFile } from '../descriptor.js'
import { buildReleaseModel } from '../model.js'
import type { RegistryItem, ReleaseModel } from '../model.js'
import { projectMarkdown } from '../project/index.js'
import { validateSchema } from '../schemas.js'
import { digest, files, isMain, json, mime, releaseVersion, replaceTree } from './files.js'
import { publishCli } from './cli.js'

type Write = (path: string, data: Buffer | string) => Promise<void>

export function checkRights(model: Record<'items' | 'unlistedItems', Pick<RegistryItem, 'id' | 'provenance'>[]>, strict: boolean) {
  const pending = [...model.items, ...model.unlistedItems].filter(({ provenance }) =>
    provenance.mode === 'extracted' && provenance.rights.includes('PENDING'))
  if (!pending.length) return
  const message = 'PENDING provenance.rights for ' + pending.map(i => i.id).join(', ')
  if (strict) throw new Error(message)
  console.warn(message)
}

export const archiveNotice = '> Archived historical design record. See the current release guides for supported contracts.\n\n'

export async function publishDocs(root: string, model: ReleaseModel, write: Write) {
  const sections = new Map<string, string[]>(['Start', 'Frontend', 'Backend', 'Registry', 'Tokens', 'Skill'].map(s => [s, []]))
  const link = (section: string, title: string, path: string) => sections.get(section)!.push('- [' + title + '](' + model.baseUrl + path + ')')
  const volumes = new Map<string, string[]>()
  const chapters: string[] = []
  const archive: string[] = []
  for (const page of model.nav) {
    const { body, title } = await projectMarkdown(root, page.source, await readFile(await sourceFile(root, page.source), 'utf8'), model)
    if (page.status === 'archived') {
      await write(page.raw, archiveNotice + body)
      archive.push('- [' + title + '](' + model.baseUrl + page.raw + ')')
      continue
    }
    await write(page.raw, body)
    const layer = page.slug.startsWith('frontend/') ? 'frontend' : page.slug.startsWith('backend/') ? 'backend' : 'start'
    link(layer[0].toUpperCase() + layer.slice(1), page.itemId ? title + ' · ' + page.itemId : title, page.raw)
    const chapter = '# ' + title + '\n\nSource: ' + model.baseUrl + page.raw + '\nRelease: ' + model.release + '\n\n' + body
    const volume = volumes.get(layer) ?? []
    volume.push(chapter)
    volumes.set(layer, volume)
    chapters.push(chapter)
  }
  link('Registry', 'Item index', 'registry.json')
  link('Tokens', 'Design tokens', 'tokens.json')
  link('Skill', 'Ancrel agent skill', 'skills/ancrel/SKILL.md')
  if (!sections.get('Backend')!.length) link('Backend', 'Backend export contract', 'schemas/backend-export.v1.json')
  sections.set('Optional', [])
  link('Optional', 'Historical design records', 'llms-archive.txt')
  await write('llms-archive.txt', '# Ancrel design archive · ' + model.release + '\n\n' + archive.join('\n') + '\n')
  const listing = Array.from(sections, ([section, links]) => '## ' + section + '\n\n' + links.join('\n')).join('\n\n')
  await write('llms.txt', '# Ancrel\n\nVersioned components, contracts and implementation guides for ' + model.release + ' (' + model.items.length + ' catalog items).\n\n' + listing + '\n')
  const full = chapters.join('\n')
  if (Buffer.byteLength(full) <= 1024 * 1024) return write('llms-full.txt', full)
  const index = ['# Ancrel documentation · ' + model.release, '']
  for (const [layer, pages] of volumes) {
    const path = 'llms-full.' + layer + '.txt'
    await write(path, pages.join('\n'))
    index.push('- [' + layer + '](' + model.baseUrl + path + ')')
  }
  await write('llms-full.txt', index.join('\n') + '\n')
}

export async function publish(root: string, strict: boolean, output = join(root, '.release')) {
  const release = releaseVersion()
  const model = await buildReleaseModel({ root, release, origin: process.env.ANCREL_ORIGIN ?? 'https://ancrel.prts.dev' })
  checkRights(model, strict)
  await replaceTree(join(output, release), async stage => {
    const write: Write = async (path, data) => {
      const target = join(stage, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, data)
    }
    const copy = async (source: string, destination = source) => write(destination, await readFile(await sourceFile(root, source)))
    const items = []
    for (const item of model.items) {
      const { id, kind, layer, language, stability, summary } = item
      const href = 'registry/' + id + '.json'
      const data = json(item)
      validateSchema('registry-item', JSON.parse(data), href)
      await write(href, data)
      items.push({ id, kind, layer, language, stability, summary, href, package: item.package.name, version: item.package.version, sha256: digest(data) })
      const exampleFiles = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'examples/' + id + '/'], { cwd: root, encoding: 'utf8' })
      for (const path of exampleFiles.split('\0').filter(Boolean)) await copy(path)
    }
    const index = { schemaVersion: 1, release, baseUrl: model.baseUrl, items }
    validateSchema('registry-index', index)
    await write('registry.json', json(index))
    await write('model.json', json(model))
    await write('mime.json', json(mime))
    for (const schema of await readdir(join(root, 'schemas'))) if (schema.endsWith('.v1.json')) await copy('schemas/' + schema)
    await copy('skills/ancrel/SKILL.md')
    const packages = new Set(model.items.filter(i => i.layer === 'frontend').map(i => i.package.name.split('/')[1]))
    for (const pkg of packages) {
      const dist = 'packages/frontend/' + pkg + '/dist/'
      for (const file of await files(join(root, dist))) if (/\.d\.[cm]?ts$/.test(file)) await copy(dist + file, 'api/' + pkg + '/' + file)
    }
    const dtcg = join(root, 'packages/frontend/tokens/dist/dtcg')
    const contexts = JSON.parse(await readFile(join(dtcg, 'index.json'), 'utf8'))
    for (const context of contexts.contexts) {
      const data = json(JSON.parse(await readFile(join(dtcg, context.file), 'utf8')))
      context.file = context.theme + '/' + context.density + '.json'
      await write('tokens/' + context.file, data)
      if (context.file === 'dark/comfortable.json') await write('tokens.json', data)
    }
    await write('tokens/index.json', json(contexts))
    const diagrams = 'apps/docs/public/diagrams/'
    const diagramFiles = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard',
      '--', diagrams + '*.svg'], { cwd: root, encoding: 'utf8' })
    for (const path of diagramFiles.split('\0').filter(Boolean)) await copy(path, 'diagrams/' + path.slice(diagrams.length))
    await publishDocs(root, model, write)
    await publishCli(root, model, write)
    const manifest = []
    for (const path of await files(stage)) {
      const data = await readFile(join(stage, path))
      manifest.push({ path, sha256: digest(data), bytes: data.length })
    }
    const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
    await write('release.json', json({ release, sourceSha, builtAt: null, files: manifest }))
  })
  console.log('Published ' + model.items.length + ' items to .release/' + release)
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { release: { type: 'boolean' } } })
  await publish(fileURLToPath(new URL('../../../../', import.meta.url)), values.release ?? false)
}
