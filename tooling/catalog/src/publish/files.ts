import { createHash } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const isMain = (url: string) => Boolean(process.argv[1] && existsSync(process.argv[1]) &&
  url === pathToFileURL(realpathSync(process.argv[1])).href)

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
export const json = (data: unknown) => JSON.stringify(data, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v, 2) + '\n'

export async function files(directory: string, regularOnly = false): Promise<string[]> {
  const paths: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isFile()) paths.push(entry.name)
    else if (entry.isDirectory()) {
      for (const child of await files(join(directory, entry.name), regularOnly)) paths.push(entry.name + '/' + child)
    } else if (regularOnly) throw new Error('Unexpected non-regular file: ' + join(directory, entry.name))
  }
  return paths.sort()
}

export async function fileHashes(directory: string) {
  const result = new Map<string, string>()
  for (const path of await files(directory, true)) result.set(path, digest(await readFile(join(directory, path))))
  return result
}

export const releaseVersion = () => {
  const value = process.env.ANCREL_RELEASE ?? '0.4.2'
  if (!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.+-]+)?$/.test(value)) throw new Error('Invalid ANCREL_RELEASE: ' + value)
  return value
}

/** Prepare a complete tree beside the destination so projection failures preserve the last good output. */
export async function replaceTree(destination: string, build: (stage: string) => Promise<void>) {
  await mkdir(dirname(destination), { recursive: true })
  const temp = await mkdtemp(join(dirname(destination), '.staging-'))
  const stage = join(temp, 'new')
  const previous = join(temp, 'previous')
  try {
    await mkdir(stage)
    await build(stage)
    if (existsSync(destination)) await rename(destination, previous)
    try { await rename(stage, destination) }
    catch (error) {
      if (existsSync(previous)) await rename(previous, destination)
      throw error
    }
  } finally { await rm(temp, { recursive: true, force: true }) }
}

export const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8',
  'schemas/*.json': 'application/schema+json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.tsx': 'text/plain; charset=utf-8', '.ts': 'text/plain; charset=utf-8',
  '.py': 'text/plain; charset=utf-8', '.sh': 'text/plain; charset=utf-8',
  '.yaml': 'text/plain; charset=utf-8', '.yml': 'text/plain; charset=utf-8',
}
