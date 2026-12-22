import assert from 'node:assert/strict'
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fileHashes, replaceTree } from '../../tooling/catalog/dist/publish/files.js'
import { repoRoot, siteRoot } from '../../tooling/catalog/dist/verify/serve.js'

// Mirror the relative paths in wrangler.jsonc, without changing the verified export.
const output = join(repoRoot, '.release/cloudflare')
const source = await fileHashes(siteRoot)
await replaceTree(output, async stage => {
  const assets = join(stage, '.release/site')
  const worker = join(stage, 'deploy/cloudflare-docs')
  await cp(join(import.meta.dirname, 'src'), join(worker, 'src'), { recursive: true })
  await copyFile(join(import.meta.dirname, 'wrangler.jsonc'), join(worker, 'wrangler.jsonc'))

  const canonical = new Map()
  const routes = []
  for (const [path, digest] of source) {
    // Repeated Next.js navigation payloads have the same MIME type and cache policy.
    // Keep each version self-contained and never alias HTML or catalog artifacts.
    const version = /^(v\/[^/]+)\/(?:.*\/)?__next\.[^/]+\.txt$/.exec(path)?.[1]
    if (version) {
      const key = version + '/' + digest
      const original = canonical.get(key)
      if (original) {
        routes.push(['/' + path, '/' + original])
        continue
      }
      canonical.set(key, path)
    }
    const dest = join(assets, path)
    await mkdir(dirname(dest), { recursive: true })
    await copyFile(join(siteRoot, path), dest)
  }
  const module = join(worker, 'src/aliases.ts')
  await writeFile(module, 'export const aliases = new Map<string, string>(' + JSON.stringify(routes) + ')\n')
  const { aliases } = await import(pathToFileURL(module).href)
  const staged = await fileHashes(assets)
  assert.equal(staged.size + aliases.size, source.size)
  for (const [path, digest] of source) {
    const target = aliases.get('/' + path)?.slice(1) ?? path
    assert.equal(staged.get(target), digest, 'Upload changed ' + path)
  }
  console.log('Verified %d URLs against %d upload files (%d aliases)', source.size, staged.size, aliases.size)
})
