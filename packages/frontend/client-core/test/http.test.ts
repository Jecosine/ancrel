import { describe, expect, it, vi } from 'vitest'
import { createHttpClient, HttpError } from '../src/index.js'
import { baseUrl } from './helpers.js'

describe('HTTP requests', () => {
  it.each([
    ['Headers', new Headers({ Authorization: 'shared', 'X-Keep': 'yes' })],
    ['object', { Authorization: 'shared', 'X-Keep': 'yes' }],
    ['sync factory', () => [['Authorization', 'shared'], ['X-Keep', 'yes']] as [string, string][]],
    ['async factory', async () => new Headers({ Authorization: 'shared', 'X-Keep': 'yes' })],
  ] as const)('merges %s defaults case-insensitively with request headers', async (_, headers) => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ saved: true }))
    const client = createHttpClient({ baseUrl, fetch, headers })
    const signal = new AbortController().signal
    const init = { signal, method: 'PUT', body: '{}', headers: { authorization: 'local', 'X-Only': 'one' } }
    await expect(client.json('records?q=1', init)).resolves.toEqual({ saved: true })
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe(baseUrl + 'records?q=1')
    expect(options).toMatchObject({ signal, method: 'PUT', body: '{}' })
    expect(Object.fromEntries(new Headers(options?.headers))).toEqual({
      authorization: 'local', 'content-type': 'application/json', 'x-keep': 'yes', 'x-only': 'one',
    })
    if (headers instanceof Headers) expect(headers.get('authorization')).toBe('shared')
  })

  it('refreshes defaults per request, preserves request Headers, and supports root-relative URLs', async () => {
    let calls = 0
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json(0))
    const headers = () => ({ Authorization: String(++calls), 'Content-Type': 'custom' })
    const client = createHttpClient({ baseUrl, fetch, headers })
    await client.json('/records', { headers: new Headers({ 'Content-Type': 'override' }) })
    await client.json('https://other.test/records')
    expect(fetch.mock.calls.map(([url, options]) => [url, ...new Headers(options?.headers).values()])).toEqual([
      ['https://example.test/records', '1', 'override'], ['https://other.test/records', '2', 'custom'],
    ])
  })

  it.each([new Response(null, { status: 204 }), new Response(''), new Response(' \n')])(
    'returns undefined for an empty JSON response', async response => {
      const client = createHttpClient({ baseUrl, fetch: async () => response })
      expect(await client.json('records')).toBeUndefined()
    })

  it.each([
    ['plain text', 'text/plain', '  plain\n', '  plain\n'],
    ['JSON string', 'application/json; charset=utf-8', '"hello"', 'hello'],
    ['wrapped content', 'application/json', '{"content":"file"}', 'file'],
    ['other JSON', 'application/custom+json', '{"value":1}', '{\n  "value": 1\n}'],
  ])('reads %s', async (_, type, body, expected) => {
    const client = createHttpClient({ baseUrl, fetch: async () => new Response(body, { headers: { 'Content-Type': type } }) })
    expect(await client.text('file')).toBe(expected)
  })

  it.each([
    { error: { message: 'Invalid', code: 'INVALID', details: ['input'] } },
    { detail: { message: 'Invalid', code: 'INVALID', details: ['input'] } },
    { message: 'Invalid', code: 'INVALID', details: ['input'] },
  ])('reads a structured JSON error', async payload => {
    const client = createHttpClient({ baseUrl, fetch: async () => Response.json(payload, { status: 422 }) })
    const error = await client.json('records').catch(e => e)
    expect(error).toBeInstanceOf(HttpError)
    expect(error).toMatchObject({ name: 'HttpError', message: 'Invalid', status: 422, code: 'INVALID', details: ['input'] })
    expect(error.rawBody).toBeUndefined()
  })

  it.each(['<html>Unavailable</html>', 'please wait', ''])('retains a non-JSON error body verbatim', async rawBody => {
    const client = createHttpClient({ baseUrl, fetch: async () => new Response(rawBody, { status: 503 }) })
    await expect(client.text('file')).rejects.toMatchObject({ status: 503, rawBody })
  })

  it('propagates malformed successful JSON as a parse failure', async () => {
    const client = createHttpClient({ baseUrl, fetch: async () => new Response('{') })
    await expect(client.json('records')).rejects.toBeInstanceOf(SyntaxError)
  })

  it.each([200, 503])('cancels a pending response body at status %i', async status => {
    const abort = new AbortController()
    const cancel = vi.fn()
    let reading!: () => void
    const started = new Promise<void>(resolve => { reading = resolve })
    const stream = new ReadableStream<Uint8Array>({ pull: reading, cancel }, { highWaterMark: 0 })
    const client = createHttpClient({ baseUrl, fetch: async () => new Response(stream, { status }) })
    const pending = client.text('file', { signal: abort.signal })
    await started
    abort.abort()
    await expect(pending).rejects.toBe(abort.signal.reason)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(stream.locked).toBe(false)
  })
})
