import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fileHashes, files, isMain, releaseVersion } from './publish/files.js'
import type { ReleaseModel } from './model.js'

export async function assemble(root: string, output = join(root, '.release'), archives: readonly string[] = []) {
  const release = releaseVersion()
  const source = join(output, release)
  const site = join(output, 'site')
  const out = join(root, 'apps/docs/out')
  const temp = await mkdtemp(join(output, '.staging-'))
  try {
    const snapshot = join(temp, 'candidate')
    await mkdir(snapshot)
    if (existsSync(out)) await cp(out, snapshot, { recursive: true })
    await cp(source, snapshot, { recursive: true })
    const candidate = await fileHashes(snapshot)
    const published = join(site, 'v', release)
    const retry = existsSync(published)
    if (retry) {
      const existing = await fileHashes(published)
      for (const path of new Set([...candidate.keys(), ...existing.keys()])) {
        if (candidate.get(path) !== existing.get(path)) {
          throw new Error(`Refusing to overwrite immutable snapshot /v/${release}/: digest mismatch on ${path}`)
        }
      }
    }

    const stage = join(temp, 'site')
    await mkdir(join(stage, 'v'), { recursive: true })
    // Hydrated releases join the same atomic promotion as the current build.
    // commit-site.py carries existing snapshots forward and indexes both sets.
    for (const version of archives) {
      if (!/^\d+\.\d+\.\d+$/.test(version) || version === release) throw new Error('Invalid archive: ' + version)
      await cp(join(output, 'archive', version), join(stage, 'v', version), { recursive: true })
    }
    for (const file of await files(source)) {
      if (!/^(?:llms(?:-archive|-full(?:\.[a-z]+)?)?\.txt|registry(?:\.json)?|tokens(?:\.json)?|raw|diagrams|schemas|skills|mime\.json|model\.json)$/.test(file.split('/')[0])) continue
      await mkdir(dirname(join(stage, file)), { recursive: true })
      await cp(join(snapshot, file), join(stage, file))
    }
    const redirects = new Set(['index.html'])
    const model: ReleaseModel = JSON.parse(await readFile(join(snapshot, 'model.json'), 'utf8'))
    const twins = new Map(model.nav.map(page => [page.slug === 'index' ? '' : 'docs/' + page.slug + '/', page.raw]))
    for (const file of candidate.keys()) {
      if (file.endsWith('.html') && (file.startsWith('docs/') || file.startsWith('catalog/') || file.startsWith('playground/'))) redirects.add(file)
    }
    for (const file of redirects) {
      const path = file.split('/').map(encodeURIComponent).join('/').replace(/(?:^|(?<=\/))index\.html$/, '')
      const url = '/v/' + release + '/' + path
      const raw = twins.get(path)
      const alternate = raw ? '<link rel="alternate" type="text/markdown" href="/v/' + release + '/' + raw.split('/').map(encodeURIComponent).join('/') + '">' : ''
      const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ancrel</title>' +
        '<script>window.location.replace(' + JSON.stringify(url) + ' + window.location.search + window.location.hash)</script>' +
        '<noscript><meta http-equiv="refresh" content="0; url=' + url + '"></noscript><link rel="canonical" href="' + url +
        '">' + alternate + '</head><body><a href="' + url + '">Open Ancrel documentation</a></body></html>\n'
      await mkdir(dirname(join(stage, file)), { recursive: true })
      await writeFile(join(stage, file), html)
    }
    const commit = fileURLToPath(new URL('../scripts/commit-site.py', import.meta.url))
    execFileSync('python3', [commit, site, stage, snapshot, release, retry ? 'retry' : 'new'])
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

if (isMain(import.meta.url)) {
  await assemble(fileURLToPath(new URL('../../../', import.meta.url)))
}
