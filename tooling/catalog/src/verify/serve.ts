import { createServer } from 'node:http'
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { within } from '../descriptor.js'
import { isMain } from '../publish/files.js'

export const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url))
export const siteRoot = join(repoRoot, '.release/site')

/** Port zero lets independent checks bind an available loopback port. */
export async function serve(directory = siteRoot, port = 0) {
  const root = await realpath(directory)
  const mime: Record<string, string> = JSON.parse(await readFile(join(root, 'mime.json'), 'utf8'))
  const server = createServer(async (request, response) => {
    try {
      if (request.method !== 'HEAD' && request.method !== 'GET') {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end()
        return
      }
      const path = decodeURIComponent((request.url ?? '/').split('?')[0])
      if (!path.startsWith('/') || path.includes('\\') || path.includes('\0') || path.split('/').includes('..')) {
        response.writeHead(404).end()
        return
      }
      let file = join(root, path)
      if (path.endsWith('/') || (await stat(file)).isDirectory()) file = join(file, 'index.html')
      file = await realpath(file)
      if (!within(root, file) || !(await stat(file)).isFile()) {
        response.writeHead(404).end()
        return
      }
      const key = /^(?:\/v\/[^/]+)?\/schemas\/[^/]+\.json$/.test(path) ? 'schemas/*.json' : extname(file)
      if (Object.hasOwn(mime, key)) response.setHeader('Content-Type', mime[key])
      const body = request.method === 'HEAD' ? undefined : await readFile(file)
      response.writeHead(200, {
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': path.startsWith('/v/') && !['.html', '.md', '.json', 'schemas/*.json'].includes(key) ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      }).end(body)
    } catch (error) {
      const missing = ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')
      response.writeHead(missing || error instanceof URIError ? 404 : 500).end()
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing TCP address')
  return {
    baseUrl: 'http://127.0.0.1:' + address.port,
    close: () => new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())),
  }
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '4173' }, dir: { type: 'string' } } })
  const server = await serve(values.dir, Number(values.port))
  console.log('Serving Ancrel at ' + server.baseUrl)
  process.once('SIGINT', () => void server.close())
  process.once('SIGTERM', () => void server.close())
}
