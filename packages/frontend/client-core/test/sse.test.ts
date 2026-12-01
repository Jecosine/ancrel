import { getEventListeners } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { decodeSse } from '../src/index.js'
import { bytes, byteStream, collect } from './helpers.js'

describe('incremental SSE decoding', () => {
  it('decodes every byte boundary, mixed line endings, multiline data, IDs and trailing frames', async () => {
    const wire = bytes(': heartbeat\r\nid: α\revent: update\nretry: 0075\r\ndata: 漢🙂\r\ndata:  two\r\n\r\ndata: {invalid')
    for (let at = 0; at <= wire.length; at++) {
      const stream = byteStream(wire.slice(0, at), wire.slice(at))
      expect(await collect(decodeSse(stream))).toEqual([
        { id: 'α', event: 'update', retry: 75, data: '漢🙂\n two' },
        { id: 'α', data: '{invalid' },
      ])
      expect(stream.locked).toBe(false)
    }
  })

  it('ignores unsupported fields, invalid IDs and retries, and distinguishes empty data from metadata', async () => {
    const body = 'id: old\n\nid: invalid\0id\n:ok\nunknown: x\nevent: unused\n\n' +
      'retry: 10ms\nretry: -2\nretry: 1.5\nretry: 99999999999999999\ndata\n\nid\ndata: {bad}\n\ndata: {"ok":true}\r'
    expect(await collect(decodeSse(byteStream(bytes(body))))).toEqual([
      { data: '', id: 'old' }, { data: '{bad}', id: '' }, { data: '{"ok":true}', id: '' },
    ])
  })

  it('preserves only the single optional field space and flushes incomplete UTF-8 at EOF', async () => {
    const stream = byteStream(bytes('data:  hello:there\ndata:\t'), Uint8Array.of(0xe2))
    expect(await collect(decodeSse(stream))).toEqual([{ data: ' hello:there\n\t�' }])
  })

  it('dispatches on bare CR without waiting for another byte and cancels on loop break', async () => {
    const cancel = vi.fn()
    const stream = new ReadableStream({ start(c) { c.enqueue(bytes('data: now\r\r')) }, cancel })
    for await (const frame of decodeSse(stream)) {
      expect(frame.data).toBe('now')
      break
    }
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(stream.locked).toBe(false)
  })

  it('propagates source errors and releases the lock', async () => {
    const issue = new Error('connection lost')
    const stream = new ReadableStream<Uint8Array>({ pull(c) { c.error(issue) } })
    await expect(collect(decodeSse(stream))).rejects.toBe(issue)
    expect(stream.locked).toBe(false)
  })

  it.each(['pending', 'buffered', 'pre-aborted'])('aborts a %s reader and removes the listener', async state => {
    const abort = new AbortController()
    const cancel = vi.fn()
    const stream = new ReadableStream<Uint8Array>({
      start(c) { if (state === 'buffered') c.enqueue(bytes('data: first\n\ndata: second\n\n')) }, cancel,
    })
    const iterator = decodeSse(stream, { signal: abort.signal })[Symbol.asyncIterator]()
    if (state === 'pre-aborted') abort.abort()
    if (state === 'buffered') expect((await iterator.next()).value.data).toBe('first')
    const pending = state === 'pending' ? iterator.next() : undefined
    abort.abort()
    expect((await (pending ?? iterator.next())).done).toBe(true)
    expect(stream.locked).toBe(false)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(getEventListeners(abort.signal, 'abort')).toHaveLength(0)
  })
})
