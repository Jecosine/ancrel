import type { StaleSafeLoader } from './types.js'

export function createStaleSafeLoader<Query, Result>(
  load: (query: Query, signal: AbortSignal) => Promise<Result>,
  options?: { debounceMs?: number },
): StaleSafeLoader<Query, Result> {
  let sequence = 0
  let abortPending: (() => void) | undefined

  return {
    load(query) {
      const request = ++sequence
      const previous = abortPending
      const controller = new AbortController()
      return new Promise<Result | undefined>((resolve, reject) => {
        const timer = setTimeout(async () => {
          try {
            const result = await load(query, controller.signal)
            if (sequence === request) resolve(result)
          } catch (error) {
            if (sequence === request) reject(error)
          } finally {
            if (sequence === request) abortPending = undefined
          }
        }, options?.debounceMs ?? 260)
        abortPending = () => {
          clearTimeout(timer)
          resolve(undefined)
          controller.abort()
        }
        previous?.()
      })
    },
    cancel() {
      sequence++
      const pending = abortPending
      abortPending = undefined
      pending?.()
    },
  }
}
