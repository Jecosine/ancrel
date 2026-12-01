import * as React from 'react'
import type { ResizableSplitProps, ResizeHandleProps, SplitStorage } from './types.js'

export const ResizableSplit = React.forwardRef<HTMLDivElement, ResizableSplitProps>(() => null)
ResizableSplit.displayName = 'ResizableSplit'

export const ResizeHandle = React.forwardRef<HTMLDivElement, ResizeHandleProps>(() => null)
ResizeHandle.displayName = 'ResizeHandle'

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
        /* Storage is optional in restricted browsing contexts. */
      }
    },
  }
}

export function computeEffectiveWidths(input: {
  container: number
  minCenter: number
  left?: { requested: number; min: number; max: number }
  right?: { requested: number; min: number; max: number }
}): {
  left?: number
  right?: number
  center: number
  leftBounds?: { min: number; max: number }
  rightBounds?: { min: number; max: number }
} {
  void input
  throw new Error('computeEffectiveWidths is scheduled for M2')
}
