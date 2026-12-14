// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createHttpClient } from '@ancrel/client-core'
import { useExperiment } from '../console-stream'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('deduplicates replayed sequences, coalesces slow reads and isolates task switches', async () => {
  vi.useFakeTimers()
  const report = vi.fn()
  const connections: AbortSignal[] = []
  const frames = new Map<string, ReadableStreamDefaultController<Uint8Array>>()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    connections.push(init.signal!)
    const id = new URL(url).pathname.split('/').at(-2)!
    return new Response(new ReadableStream({ start(controller) { frames.set(id, controller) } }),
      { headers: { 'content-type': 'text/event-stream' } })
  })
  const reads: { signal: AbortSignal; resolve(value: Response): void }[] = []
  const client = createHttpClient({ baseUrl: location.origin + '/api/v1/',
    fetch: (_, init) => new Promise<Response>(resolve => reads.push({ signal: init!.signal!, resolve })) })
  const { result, unmount } = renderHook(() => useExperiment<{ experiment_id: string }, string[]>(client, report))
  const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  function send(connection: string, task: string, seq: number) {
    const data = JSON.stringify({ task_id: task, seq, type: 'progress', payload: { status: task } })
    frames.get(connection)!.enqueue(new TextEncoder().encode('event: progress\ndata: ' + data + '\n\n'))
  }
  act(() => result.current.start({ experiment_id: 'first' }))
  await advance(1)
  for (const seq of [2, 1, 2, 2]) send('first', 'first', seq)
  send('first', 'other', 3)
  await advance(110)
  expect(result.current.events.map(e => e.seq)).toEqual([1, 2])
  expect(reads).toHaveLength(2)
  for (let i = 3; i < 103; i++) send('first', 'first', i)
  await advance(300)
  expect(result.current.events).toHaveLength(102)
  expect(reads).toHaveLength(2)
  reads[0].resolve(Response.json({ experiment_id: 'first' }))
  reads[1].resolve(Response.json(['first']))
  await advance(200)
  expect(result.current.archive).toEqual(['first'])
  expect(reads).toHaveLength(4)
  act(() => result.current.start({ experiment_id: 'second' }))
  await advance(1)
  expect(connections[0].aborted).toBe(true)
  expect(reads[2].signal.aborted).toBe(true)
  expect(result.current.events).toEqual([])
  reads[2].resolve(Response.json({ experiment_id: 'first' }))
  reads[3].resolve(Response.json(['stale']))
  send('second', 'second', 1)
  await advance(120)
  expect(result.current.task).toBe('second')
  expect(result.current.archive).toBeUndefined()
  expect(result.current.events.map(e => e.text)).toEqual(['second'])
  unmount()
  expect(connections[1].aborted).toBe(true)
  expect(reads[4].signal.aborted).toBe(true)
  expect(report).not.toHaveBeenCalled()
})
