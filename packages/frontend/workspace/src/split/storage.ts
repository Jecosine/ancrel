import type { SplitStorage } from './types.js'

export function createLocalStorageSplitStorage(namespace = 'ac:split:v1:'): SplitStorage {
  return {
    read(key) {
      try {
        return globalThis.localStorage.getItem(namespace + key)
      } catch {
        return null
      }
    },
    write(key, value) {
      try {
        globalThis.localStorage.setItem(namespace + key, value)
      } catch {
        // The mounted split retains its in-memory preference.
      }
    },
  }
}

export const localStorageSplitStorage = createLocalStorageSplitStorage()
