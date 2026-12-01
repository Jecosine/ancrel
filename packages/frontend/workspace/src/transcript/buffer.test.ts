import { afterEach, expect, it, vi } from 'vitest'
import { createRafEventBuffer } from './buffer.js'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('falls back to a cancellable timer and publishes sorted, deduplicated snapshots', () => {
  vi.stubGlobal('requestAnimationFrame', undefined)
  vi.useFakeTimers()
  const publish = vi.fn()
  const buffer = createRafEventBuffer(publish)
  buffer.push({ seq: 8, kind: 'delta', text: 'old' })
  buffer.push({ seq: 1, kind: 'notice' })
  buffer.push({ seq: 8, kind: 'delta', text: 'new' })
  expect(vi.getTimerCount()).toBe(1)
  vi.runAllTimers()
  const snapshot = publish.mock.calls[0][0]
  expect(snapshot).toEqual([{ seq: 1, kind: 'notice' }, { seq: 8, kind: 'delta', text: 'new' }])
  buffer.push({ seq: 2, kind: 'reasoning' })
  buffer.flush()
  buffer.flush()
  expect(publish.mock.calls[1][0]).toEqual([snapshot[0], { seq: 2, kind: 'reasoning' }, snapshot[1]])
  expect(snapshot).toHaveLength(2)
  buffer.push({ seq: 4, kind: 'tool' })
  buffer.dispose()
  buffer.dispose()
  buffer.flush()
  buffer.push({ seq: 7, kind: 'delta' })
  expect(vi.getTimerCount()).toBe(0)
  expect(publish).toHaveBeenCalledTimes(2)
})

it('allows an event pushed during publication to schedule its own frame', () => {
  vi.stubGlobal('requestAnimationFrame', undefined)
  vi.useFakeTimers()
  const publish = vi.fn(() => {
    if (publish.mock.calls.length === 1) buffer.push({ seq: 2, kind: 'delta' })
  })
  const buffer = createRafEventBuffer(publish)
  buffer.push({ seq: 1, kind: 'delta' })
  vi.runAllTimers()
  expect(publish).toHaveBeenCalledTimes(2)
  buffer.dispose()
})
