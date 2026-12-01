import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { files, isMain, releaseVersion, replaceTree } from './publish/files.js'

export async function assemble(root: string, output = join(root, '.release')) {
  const release = releaseVersion()
  const source = join(output, release)
  const site = join(output, 'site')
  const out = join(root, 'apps/docs/out')
  await replaceTree(site, async stage => {
    const snapshot = join(stage, 'v', release)
    await mkdir(snapshot, { recursive: true })
    const archived = join(site, 'v')
    if (existsSync(archived)) {
      for (const name of await readdir(archived)) {
        if (name !== release) await cp(join(archived, name), join(stage, 'v', name), { recursive: true })
      }
    }
    if (existsSync(out)) await cp(out, snapshot, { recursive: true })
    await cp(source, snapshot, { recursive: true })
    for (const name of await readdir(source)) {
      if (/^(?:llms(?:-full(?:\.[a-z]+)?)?\.txt|registry(?:\.json)?|tokens(?:\.json)?|raw|schemas|skills|mime\.json)$/.test(name)) {
        await cp(join(source, name), join(stage, name), { recursive: true })
      }
    }
    const redirects = new Set(['index.html'])
    if (existsSync(join(out, 'docs'))) {
      for (const file of await files(join(out, 'docs'))) if (file.endsWith('.html')) redirects.add('docs/' + file)
    }
    for (const file of redirects) {
      const path = file.split('/').map(encodeURIComponent).join('/').replace(/(?:^|(?<=\/))index\.html$/, '')
      const url = '/v/' + release + '/' + path
      const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ancrel</title>' +
        '<meta http-equiv="refresh" content="0; url=' + url + '"><link rel="canonical" href="' + url +
        '"></head><body><a href="' + url + '">Open Ancrel documentation</a></body></html>\n'
      await mkdir(dirname(join(stage, file)), { recursive: true })
      await writeFile(join(stage, file), html)
    }
  })
}

if (isMain(import.meta.url)) {
  await assemble(fileURLToPath(new URL('../../../', import.meta.url)))
}
