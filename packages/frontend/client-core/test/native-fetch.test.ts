import { createServer } from 'node:http'
import { expect, it } from 'vitest'
import { createHttpClient, postStream, subscribe } from '../src/index.js'
import { collect } from './helpers.js'

it('resumes with the UTF-8 cursor over native Fetch and submits a redirected command only once', async () => {
  const cursor = '消息/🙂'
  const requests: string[] = []
  let id: string | undefined
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost')
    requests.push(req.method + ' ' + url.pathname)
    switch (url.pathname) {
      case '/snapshot':
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ cursor }))
        break
      case '/events':
        id = req.headers['last-event-id'] as string
        res.setHeader('Content-Type', 'text/event-stream')
        res.end('event: done\r\ndata: ' + url.searchParams.get('after') + '\r\n')
        break
      case '/command':
        res.writeHead(307, { Location: '/redirect' }).end()
        break
      default:
        res.writeHead(404).end()
    }
  })
  try {
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener')
    const client = { baseUrl: `http://127.0.0.1:${address.port}/` }
    const snapshot = await createHttpClient(client).json<{ cursor: string }>('snapshot')
    const frames = await collect(subscribe({
      url: 'events', client, cursor: snapshot.cursor, isTerminal: f => f.event === 'done',
    }))
    expect(frames.map(f => f.data)).toEqual([cursor])
    expect(Buffer.from(id!, 'latin1').toString('utf8')).toBe(cursor)
    await expect(collect(postStream('command', { text: 'hello' }, { client }))).rejects.toBeInstanceOf(TypeError)
    expect(requests).toEqual(['GET /snapshot', 'GET /events', 'POST /command'])
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections() })
  }
})
