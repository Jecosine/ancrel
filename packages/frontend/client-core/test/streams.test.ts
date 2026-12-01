import { getEventListeners } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { postStream, subscribe } from '../src/index.js'
import type { SseFrame } from '../src/index.js'
import { baseUrl, bytes, collect } from './helpers.js'

const events = 'events?limit=5'
const end = 'event: done\ndata: final\n\n'
const isTerminal = (frame: SseFrame) => frame.event === 'done'
afterEach(() => vi.useRealTimers())

function hangingStream(wire?: string) {
  const cancel = vi.fn()
  const stream = new ReadableStream<Uint8Array>({
    start(c) { if (wire) c.enqueue(bytes(wire)) }, cancel,
  })
  return { stream, cancel }
}

describe('GET subscriptions', () => {
  it('sends a cursor in both locations, preserves other query parameters and stops on terminal', async () => {
    const { stream, cancel } = hangingStream('data: progress\n\n' + end + 'data: ignored\n\n')
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(stream))
    const signal = new AbortController().signal
    const iterator = subscribe({
      url: events + '&after=old#log', cursor: 'a+b /42', signal, isTerminal,
      client: { baseUrl, fetch, headers: async () => ({ Authorization: 'token', Accept: '*/*' }) },
      onUnexpectedEof: 'reconnect',
    })[Symbol.asyncIterator]()
    expect((await iterator.next()).value.data).toBe('progress')
    expect((await iterator.next()).value.event).toBe('done')
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(stream.locked).toBe(false)
    expect((await iterator.next()).done).toBe(true)
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe(baseUrl + events + '&after=a%2Bb+%2F42#log')
    expect(init).toMatchObject({ method: 'GET', signal })
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
      accept: 'text/event-stream', authorization: 'token', 'last-event-id': 'a+b /42',
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([['on-id', 'partial'], ['on-dispatch', 'sent']] as const)(
    '%s resumes from %s after a read failure inside an event', async (commitCursor, expected) => {
      let reads = 0
      const stream = new ReadableStream<Uint8Array>({
        pull(c) {
          if (reads++ === 0) c.enqueue(bytes('id: sent\ndata: one\n\nid: partial\ndata: unfinished\n'))
          else c.error(new TypeError('connection lost'))
        },
      })
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(new Response(stream)).mockResolvedValueOnce(new Response(end))
      const frames = await collect(subscribe({
        url: events, client: { baseUrl, fetch }, commitCursor,
        backoff: { initialMs: 0 }, onUnexpectedEof: 'error', isTerminal,
      }))
      expect(frames.map(f => f.data)).toEqual(['one', 'final'])
      expect(stream.locked).toBe(false)
      expect(String(fetch.mock.calls[0][0])).toBe(baseUrl + events)
      expect(new Headers(fetch.mock.calls[0][1]?.headers).has('Last-Event-ID')).toBe(false)
      expect(String(fetch.mock.calls[1][0])).toBe(baseUrl + events + '&after=' + expected)
      expect(new Headers(fetch.mock.calls[1][1]?.headers).get('Last-Event-ID')).toBe(expected)
    })

  it('clears an empty ID and preserves raw relative URLs when using ambient fetch', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('id:\n\n')).mockResolvedValueOnce(new Response(end))
    vi.stubGlobal('fetch', fetch)
    try {
      await collect(subscribe({ url: '../events?after=stale', cursor: '0', onUnexpectedEof: 'reconnect', isTerminal, backoff: { initialMs: 0 } }))
      expect(fetch.mock.calls.map(([url]) => url)).toEqual(['../events?after=0', '../events'])
      expect(new Headers(fetch.mock.calls[1][1]?.headers).has('Last-Event-ID')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each(['close', 'error', 'reconnect'] as const)('applies the %s policy only to clean EOF', async policy => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('id: 8\ndata: first')).mockResolvedValueOnce(new Response(end))
    const iterator = subscribe({
      url: events, client: { baseUrl, fetch }, onUnexpectedEof: policy, isTerminal, backoff: { initialMs: 0 },
    })[Symbol.asyncIterator]()
    expect((await iterator.next()).value.data).toBe('first')
    if (policy === 'error') {
      await expect(iterator.next()).rejects.toMatchObject({ name: 'HttpError', code: 'UNEXPECTED_EOF', status: 200 })
    } else {
      if (policy === 'reconnect') expect((await iterator.next()).value.event).toBe('done')
      expect((await iterator.next()).done).toBe(true)
    }
    expect(fetch).toHaveBeenCalledTimes(policy === 'reconnect' ? 2 : 1)
  })

  it('backs off on failure, caps the delay, and resets it on a successful connection', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response('data: online\n\n'))
      .mockResolvedValueOnce(new Response(end))
    const pending = collect(subscribe({
      url: events, client: { baseUrl, fetch }, isTerminal, onUnexpectedEof: 'reconnect',
      backoff: { maxMs: 2500 },
    }))
    for (const [i, delay] of [1200, 2160, 2500, 1200].entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(fetch).toHaveBeenCalledTimes(i + 1)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetch).toHaveBeenCalledTimes(i + 2)
    }
    expect((await pending).map(f => f.data)).toEqual(['online', 'final'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('propagates failures from the caller predicate and cancels the stream', async () => {
    const { stream, cancel } = hangingStream('data: item\n\n')
    const issue = new Error('invalid application event')
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(stream))
    await expect(collect(subscribe({
      url: events, client: { baseUrl, fetch }, isTerminal() { throw issue },
    }))).rejects.toBe(issue)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('uses configured backoff, factor and fractional jitter within the cap', async () => {
    vi.useFakeTimers()
    const random = vi.spyOn(Math, 'random').mockReturnValue(1)
    try {
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(new Response(end))
      const pending = collect(subscribe({
        url: events, client: { baseUrl, fetch }, isTerminal,
        backoff: { initialMs: 100, factor: 3, maxMs: 400, jitter: 0.5 },
      }))
      await vi.advanceTimersByTimeAsync(149)
      expect(fetch).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(400)
      expect(fetch).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect((await pending).map(f => f.event)).toEqual(['done'])
    } finally {
      random.mockRestore()
    }
  })

  it('aborts pending backoff immediately with no timer, callback or reconnect', async () => {
    vi.useFakeTimers()
    const abort = new AbortController()
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error('offline'))
    const predicate = vi.fn()
    const pending = collect(subscribe({ url: events, client: { baseUrl, fetch }, signal: abort.signal, isTerminal: predicate }))
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(1)
    abort.abort()
    expect(vi.getTimerCount()).toBe(0)
    expect(await pending).toEqual([])
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(predicate).not.toHaveBeenCalled()
    expect(getEventListeners(abort.signal, 'abort')).toHaveLength(0)
  })
})

describe('POST command streams', () => {
  it('posts JSON once and cancels before yielding the completion frame', async () => {
    const { stream, cancel } = hangingStream('data: partial\n\ndata: stop\n\ndata: ignored\n\n')
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(stream))
    const signal = new AbortController().signal
    const isDone = vi.fn((f: SseFrame) => f.data === 'stop')
    const iterator = postStream('commands', { text: 'hello' }, {
      client: { baseUrl, fetch, headers: { Authorization: 'token' } }, signal, isDone,
    })[Symbol.asyncIterator]()
    expect((await iterator.next()).value.data).toBe('partial')
    expect((await iterator.next()).value.data).toBe('stop')
    expect(stream.locked).toBe(false)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect((await iterator.next()).done).toBe(true)
    expect(isDone).toHaveBeenCalledTimes(2)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe(baseUrl + 'commands')
    expect(init).toMatchObject({ method: 'POST', signal, redirect: 'error', body: '{"text":"hello"}' })
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
      accept: 'text/event-stream', authorization: 'token', 'content-type': 'application/json',
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each(['done', 'interrupted'])('accepts the default %s event at EOF', async name => {
    const fetch = async () => new Response('event: ' + name + '\ndata: ok')
    const frames = await collect(postStream('commands', {}, { client: { baseUrl, fetch } }))
    expect(frames.map(f => f.event)).toEqual([name])
  })

  it.each([
    [new Response('data: incomplete'), 200, { code: 'UNEXPECTED_EOF' }],
    [new Response(null, { status: 204 }), 204, { code: 'UNEXPECTED_EOF' }],
    [new Response('missing', { status: 404 }), 404, { rawBody: 'missing' }],
    [Response.json({ error: { code: 'BUSY', message: 'Try later' } }, { status: 503 }), 503, { code: 'BUSY' }],
  ] as const)('surfaces unsuccessful completion without replaying', async (response, status, fields) => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response)
    await expect(collect(postStream('commands', {}, { client: { baseUrl, fetch } }))).rejects.toMatchObject({
      name: 'HttpError', status, ...fields,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(response.body?.locked ?? false).toBe(false)
  })

  it('propagates a stream read error without replay', async () => {
    const issue = new Error('socket closed')
    const stream = new ReadableStream<Uint8Array>({ pull(c) { c.error(issue) } })
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(stream))
    await expect(collect(postStream('commands', {}, { client: { baseUrl, fetch } }))).rejects.toBe(issue)
    expect(stream.locked).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe.each(['GET', 'POST'])('%s cancellation', method => {
  function run(client: { baseUrl: string; fetch: typeof globalThis.fetch; headers?: () => Promise<Headers> },
    signal: AbortSignal, predicate = vi.fn()) {
    return method === 'GET'
      ? subscribe({ url: events, client, signal, isTerminal: predicate, onUnexpectedEof: 'reconnect' })
      : postStream('commands', {}, { client, signal, isDone: predicate })
  }

  it('skips a pre-aborted request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    expect(await collect(run({ baseUrl, fetch }, AbortSignal.abort()))).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('stops while an async header factory is pending', async () => {
    const abort = new AbortController()
    const fetch = vi.fn<typeof globalThis.fetch>()
    let finish!: (h: Headers) => void
    const headers = () => new Promise<Headers>(resolve => { finish = resolve })
    const pending = collect(run({ baseUrl, fetch, headers }, abort.signal))
    abort.abort()
    expect(await pending).toEqual([])
    finish(new Headers())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('cancels a late response from a fetch implementation that ignores the signal', async () => {
    const abort = new AbortController()
    let finish!: (r: Response) => void
    const fetch = vi.fn<typeof globalThis.fetch>(() => new Promise(resolve => { finish = resolve }))
    const pending = collect(run({ baseUrl, fetch }, abort.signal))
    abort.abort()
    expect(await pending).toEqual([])
    const { stream, cancel } = hangingStream()
    finish(new Response(stream))
    await Promise.resolve()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each(['paused', 'pending read'])('cancels a %s stream and suppresses remaining callbacks', async state => {
    const abort = new AbortController()
    const wire = 'data: first\n\n' + (state === 'paused' ? end : '')
    const { stream, cancel } = hangingStream(wire)
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(stream))
    const predicate = vi.fn().mockReturnValue(false)
    const iterator = run({ baseUrl, fetch }, abort.signal, predicate)[Symbol.asyncIterator]()
    expect((await iterator.next()).value.data).toBe('first')
    const pending = state === 'pending read' ? iterator.next() : undefined
    abort.abort()
    expect(stream.locked).toBe(false)
    expect((await (pending ?? iterator.next())).done).toBe(true)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(predicate).toHaveBeenCalledTimes(1)
    expect(getEventListeners(abort.signal, 'abort')).toHaveLength(0)
  })
})
