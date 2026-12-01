import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createStaleSafeLoader } from './index.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

it('debounces rapid calls for 260ms and settles superseded timers', async () => {
  const request = vi.fn(async (query: string) => query.length)
  const loader = createStaleSafeLoader(request)
  const first = loader.load('a')
  await vi.advanceTimersByTimeAsync(259)
  const second = loader.load('abc')
  expect(await first).toBeUndefined()
  await vi.advanceTimersByTimeAsync(259)
  expect(request).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(await second).toBe(3)
  expect(request).toHaveBeenCalledTimes(1)
})

it('discards a slow first response after the newer response succeeds, even if abort is ignored', async () => {
  const slow = deferred<string>()
  const fast = deferred<string>()
  const request = vi.fn((query: string, _signal: AbortSignal) => query === 'one' ? slow.promise : fast.promise)
  const loader = createStaleSafeLoader(request, { debounceMs: 1 })
  const first = loader.load('one')
  await vi.advanceTimersByTimeAsync(1)
  const second = loader.load('two')
  expect(request.mock.calls[0][1].aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(1)
  fast.resolve('new')
  expect(await second).toBe('new')
  slow.resolve('old')
  expect(await first).toBeUndefined()
})

it('cancels both scheduled and active work, ignores stale errors and allows reuse', async () => {
  const pending = deferred<string>()
  const request = vi.fn((_: number, _signal: AbortSignal) => pending.promise)
  const loader = createStaleSafeLoader(request, { debounceMs: 0 })
  const queued = loader.load(1)
  loader.cancel()
  expect(await queued).toBeUndefined()
  const active = loader.load(2)
  await vi.runAllTimersAsync()
  loader.cancel()
  loader.cancel()
  expect(request).toHaveBeenCalledTimes(1)
  expect(request.mock.calls[0][1].aborted).toBe(true)
  expect(await active).toBeUndefined()
  pending.reject(new Error('late'))
  request.mockResolvedValueOnce('done')
  const next = loader.load(3)
  await vi.runAllTimersAsync()
  expect(await next).toBe('done')
})

it('propagates errors from the current request', async () => {
  const error = new Error('offline')
  const loader = createStaleSafeLoader(async () => { throw error })
  const assertion = expect(loader.load(undefined)).rejects.toBe(error)
  await vi.runAllTimersAsync()
  await assertion
})
