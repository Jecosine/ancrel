import { httpError, isCancellation, isPermanent, request } from './http.js'
import { readFrames } from './sse.js'
import type { PostStreamOptions, SseFrame, SubscribeOptions } from './types.js'

function withCursor(url: string, cursor: string): string {
  // Preserve the original path, including browser-relative and protocol-relative URLs.
  const hash = url.indexOf('#')
  const path = hash < 0 ? url : url.slice(0, hash)
  const query = path.indexOf('?')
  const params = new URLSearchParams(query < 0 ? '' : path.slice(query + 1))
  if (cursor === '') params.delete('after')
  else params.set('after', cursor)
  const pathname = query < 0 ? path : path.slice(0, query)
  const search = params.size ? '?' + params : ''
  return pathname + search + (hash < 0 ? '' : url.slice(hash))
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise(resolve => {
    function finish() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish, { once: true })
  })
}

function earlyEnd(status: number) {
  return httpError('Event stream ended before a completion frame', status, { code: 'UNEXPECTED_EOF' })
}

async function* subscriptionFrames(options: SubscribeOptions): AsyncGenerator<SseFrame> {
  const { client, signal, commitCursor = 'on-id', onUnexpectedEof = 'close' } = options
  const { initialMs = 1200, factor = 1.8, maxMs = 10000, jitter = 0 } = options.backoff ?? {}
  const { maxRetries = Infinity, random = Math.random, clock = wait } = options
  let retries = 0
  let delay = initialMs
  let cursor = options.cursor
  function commit(id: string) {
    // Decimal sequence IDs have an order. Opaque IDs follow wire order and
    // an explicitly empty SSE ID still clears the resume header.
    if (cursor && /^\d+$/.test(cursor) && /^\d+$/.test(id) && BigInt(id) < BigInt(cursor)) return
    cursor = id
  }
  while (!signal?.aborted) {
    const url = cursor == null ? options.url : withCursor(options.url, cursor)
    const headers = new Headers({ Accept: 'text/event-stream' })
    if (cursor) {
      // Fetch header values are byte strings. The SSE header carries the UTF-8 ID.
      const byteString = encodeURIComponent(cursor).replace(/%([\dA-F]{2})/g,
        (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
      headers.set('Last-Event-ID', byteString)
    }

    let failure: unknown
    let cleanEnd = false
    try {
      const response = await request(client, url, { method: 'GET', signal, headers })
      if (response.body) {
        let first = true
        const frames = readFrames(response.body, signal, commitCursor === 'on-id' ? commit : undefined)
        for await (const frame of frames) {
          if (signal?.aborted) return
          if (first) {
            first = false
            retries = 0
            delay = initialMs
          }
          if (commitCursor === 'on-dispatch' && frame.id !== undefined) commit(frame.id)
          yield frame
        }
      }
      if (onUnexpectedEof === 'close') return
      cleanEnd = true
      failure = earlyEnd(response.status)
    } catch (error) {
      if (isCancellation(error, signal)) return
      failure = error
    }
    if (signal?.aborted) return
    const retrying = !(cleanEnd && onUnexpectedEof === 'error') && !isPermanent(failure) && retries < maxRetries
    options.onError?.(failure, retrying)
    if (!retrying) throw failure
    if (signal?.aborted) return
    const spread = jitter ? 1 + (random() * 2 - 1) * jitter : 1
    retries++
    try {
      await clock(Math.min(maxMs, Math.max(0, delay * spread)), signal)
    } catch (error) {
      if (isCancellation(error, signal)) return
      throw error
    }
    delay = Math.min(maxMs, delay * factor)
  }
}

// Close the source before handing the terminal frame to a consumer who may pause there.
async function* untilTerminal(
  frames: AsyncIterable<SseFrame>, signal?: AbortSignal, predicate?: (frame: SseFrame) => boolean,
  requireDoneStatus?: number,
): AsyncGenerator<SseFrame> {
  let terminal: SseFrame | undefined
  for await (const frame of frames) {
    if (signal?.aborted) return
    if (predicate?.(frame)) {
      terminal = frame
      break
    }
    if (signal?.aborted) return
    yield frame
  }
  if (signal?.aborted) return
  if (terminal) yield terminal
  else if (requireDoneStatus !== undefined) throw earlyEnd(requireDoneStatus)
}

export function subscribe(options: SubscribeOptions): AsyncIterable<SseFrame> {
  return untilTerminal(subscriptionFrames(options), options.signal, options.isTerminal)
}

export async function* postStream(
  url: string, body: unknown, options: PostStreamOptions = {},
): AsyncIterable<SseFrame> {
  const { client, signal, isDone = frame => frame.event === 'done' || frame.event === 'interrupted' } = options
  if (signal?.aborted) return
  let response: Response
  try {
    response = await request(client, url, {
      method: 'POST',
      redirect: 'error',
      headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (isCancellation(error, signal)) return
    throw error
  }
  if (!response.body) {
    if (signal?.aborted) return
    throw earlyEnd(response.status)
  }
  try {
    yield* untilTerminal(readFrames(response.body, signal), signal, isDone, response.status)
  } catch (error) {
    if (!isCancellation(error, signal)) throw error
  }
}
