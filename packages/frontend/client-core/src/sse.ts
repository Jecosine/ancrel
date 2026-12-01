import { readUtf8 } from './body.js'
import type { SseFrame } from './types.js'

export function decodeSse(
  body: ReadableStream<Uint8Array>, options?: { signal?: AbortSignal },
): AsyncIterable<SseFrame> {
  return readFrames(body, options?.signal)
}

// The subscription needs to observe IDs even when a connection drops mid-event.
export async function* readFrames(
  body: ReadableStream<Uint8Array>, signal?: AbortSignal, onId?: (id: string) => void,
): AsyncGenerator<SseFrame> {
  let skipLF = false
  const fragments: string[] = []
  let data: string[] = []
  let event: string | undefined
  let id: string | undefined
  let retry: number | undefined

  function flush(): SseFrame | undefined {
    const frame = data.length ? { data: data.join('\n'), event, id, retry } : undefined
    data = []
    event = undefined
    retry = undefined
    return frame
  }

  function consume(line: string): SseFrame | undefined {
    if (line === '') return flush()
    const colon = line.indexOf(':')
    const key = colon < 0 ? line : line.slice(0, colon)
    const value = colon < 0 ? '' : line.slice(colon + (line[colon + 1] === ' ' ? 2 : 1))
    switch (key) {
      case 'data': data.push(value); break
      case 'event': event = value; break
      case 'id':
        if (!value.includes('\0')) {
          id = value
          onId?.(id)
        }
        break
      case 'retry':
        if (/^\d+$/.test(value) && Number.isSafeInteger(Number(value))) retry = Number(value)
        break
    }
  }

  function* parse(text: string): Generator<SseFrame> {
    if (!text.length) return
    let start = skipLF && text.startsWith('\n') ? 1 : 0
    skipLF = text.endsWith('\r')
    const endings = /\r\n|[\r\n]/g
    endings.lastIndex = start
    for (let match = endings.exec(text); match; match = endings.exec(text)) {
      fragments.push(text.slice(start, match.index))
      const frame = consume(fragments.join(''))
      fragments.length = 0
      start = endings.lastIndex
      if (frame) yield frame
      if (signal?.aborted) return
    }
    if (start < text.length) fragments.push(text.slice(start))
  }

  for await (const text of readUtf8(body, signal)) {
    if (signal?.aborted) return
    yield* parse(text)
  }
  if (signal?.aborted) return
  if (fragments.length) consume(fragments.join(''))
  const frame = flush()
  if (frame) yield frame
}
