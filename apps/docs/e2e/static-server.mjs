import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'

const release = process.env.ANCREL_RELEASE || '0.3.0'
const prefix = '/v/' + release + '/'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.md': 'text/markdown', '.txt': 'text/plain', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const out = resolve('out')
const snapshot = resolve('../../.release', release)

createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname
  if (path.startsWith(prefix)) {
    const url = path.slice(prefix.length) + (path.endsWith('/') ? 'index.html' : '')
    // Test the actual Next export. Raw documents and JSON come from the publisher.
    for (const directory of [out, snapshot]) {
      const file = resolve(directory, url)
      if (!file.startsWith(directory + sep) || !existsSync(file) || !statSync(file).isFile()) continue
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' })
      createReadStream(file).pipe(response)
      return
    }
  }
  response.writeHead(404).end()
}).listen(Number(process.env.ANCREL_E2E_PORT || 4174), '127.0.0.1')
