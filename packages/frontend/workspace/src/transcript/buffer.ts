import type { EventRecord, RafEventBuffer } from './types.js'

export function createRafEventBuffer(onFlush: (events: readonly EventRecord[]) => void): RafEventBuffer {
  const events = new Map<number, EventRecord>()
  let cancelFrame: (() => void) | undefined
  let dirty = false
  let disposed = false

  function flush() {
    cancelFrame?.()
    cancelFrame = undefined
    if (disposed || !dirty) return
    dirty = false
    onFlush([...events.values()].sort((left, right) => left.seq - right.seq))
  }

  return {
    push(event) {
      if (disposed) return
      events.set(event.seq, event)
      dirty = true
      if (cancelFrame) return
      if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
        const id = requestAnimationFrame(flush)
        cancelFrame = () => cancelAnimationFrame(id)
      } else {
        const timer = setTimeout(flush, 16)
        cancelFrame = () => clearTimeout(timer)
      }
    },
    flush,
    dispose() {
      disposed = true
      cancelFrame?.()
      cancelFrame = undefined
      events.clear()
    },
  }
}
