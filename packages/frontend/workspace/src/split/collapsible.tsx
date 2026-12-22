import * as React from 'react'
import {
  CollapsibleSplit,
  type CollapsibleSplitProps,
  type SplitCollapsed,
  type SplitPane,
  type SplitPaneKey,
  type SplitSizes,
} from '@ancrel/ui'
import type { SplitStorage } from './types.js'
import { localStorageSplitStorage } from './storage.js'

export interface PersistedCollapsibleSplitProps extends CollapsibleSplitProps {
  persistKey?: string
  storage?: SplitStorage | null
}

const FALLBACK_SIZE = 320

function defaultsOf(
  panes: readonly [SplitPane, SplitPane],
  configured?: SplitSizes,
): SplitSizes {
  return configured ?? {
    first: panes[0].defaultSize ?? FALLBACK_SIZE,
    second: panes[1].defaultSize ?? FALLBACK_SIZE,
  }
}

function initialCollapsed(
  panes: readonly [SplitPane, SplitPane],
  configured?: SplitCollapsed,
): SplitCollapsed {
  return {
    first: configured?.first ?? panes[0].defaultCollapsed ?? false,
    second: configured?.second ?? panes[1].defaultCollapsed ?? false,
  }
}

function readSizes(storage: SplitStorage, key: string): SplitSizes | undefined {
  try {
    const raw = storage.read(key)
    if (!raw) return undefined
    const value = JSON.parse(raw) as Partial<SplitSizes>
    if (typeof value?.first !== 'number' || typeof value?.second !== 'number') return undefined
    if (!Number.isFinite(value.first) || !Number.isFinite(value.second)) return undefined
    return { first: value.first, second: value.second }
  } catch {
    return undefined
  }
}

function readCollapsed(storage: SplitStorage, key: string): SplitCollapsed | undefined {
  try {
    const raw = storage.read(key)
    if (!raw) return undefined
    const value = JSON.parse(raw) as SplitCollapsed
    if (!value || typeof value !== 'object') return undefined
    return {
      ...(typeof value.first === 'boolean' ? { first: value.first } : {}),
      ...(typeof value.second === 'boolean' ? { second: value.second } : {}),
    }
  } catch {
    return undefined
  }
}

function write(storage: SplitStorage, key: string, value: string | undefined) {
  try {
    // An empty record clears the preference so later changes to defaults apply.
    storage.write(key, value ?? '')
  } catch {
    // Keep the mounted in-memory state when the host rejects the write.
  }
}

/**
 * `CollapsibleSplit` with commit-only persistence. Server rendering and the first client
 * render use the configured defaults; saved sizes and collapse state load after mount.
 */
export const PersistedCollapsibleSplit = React.forwardRef<HTMLDivElement, PersistedCollapsibleSplitProps>(
  function PersistedCollapsibleSplit(
    {
      persistKey,
      storage = localStorageSplitStorage,
      sizes: controlledSizes,
      defaultSizes,
      collapsed: controlledCollapsed,
      defaultCollapsed,
      panes,
      onSizeChange,
      onCollapsedChange,
      onReset,
      ...rest
    },
    ref,
  ) {
    const sizeKey = persistKey ? `${persistKey}:collapsible:sizes` : undefined
    const collapsedKey = persistKey ? `${persistKey}:collapsible:collapsed` : undefined
    const [sizes, setSizes] = React.useState<SplitSizes>(() => controlledSizes ?? defaultsOf(panes, defaultSizes))
    const [collapsed, setCollapsed] = React.useState<SplitCollapsed>(() => (
      controlledCollapsed ?? initialCollapsed(panes, defaultCollapsed)
    ))

    React.useEffect(() => {
      if (!sizeKey || !collapsedKey || !storage) return
      const savedSizes = readSizes(storage, sizeKey)
      const savedCollapsed = readCollapsed(storage, collapsedKey)
      if (savedSizes) setSizes(savedSizes)
      if (savedCollapsed) setCollapsed(savedCollapsed)
    }, [sizeKey, collapsedKey, storage])

    const currentSizes = controlledSizes ?? sizes
    const currentCollapsed = controlledCollapsed ?? collapsed

    function handleSizeChange(next: SplitSizes) {
      if (!controlledSizes) setSizes(next)
      if (sizeKey && storage) write(storage, sizeKey, JSON.stringify(next))
      onSizeChange?.(next)
    }

    function handleReset() {
      if (sizeKey && storage) write(storage, sizeKey, undefined)
      if (!controlledSizes) setSizes(defaultsOf(panes, defaultSizes))
      onReset?.()
    }

    function handleCollapsedChange(id: SplitPaneKey, next: boolean) {
      const updated: SplitCollapsed = { ...currentCollapsed, [id]: next }
      if (!controlledCollapsed) setCollapsed(updated)
      if (collapsedKey && storage) {
        const any = updated.first === true || updated.second === true
        write(storage, collapsedKey, any
          ? JSON.stringify({
            ...(updated.first === true ? { first: true } : {}),
            ...(updated.second === true ? { second: true } : {}),
          })
          : undefined)
      }
      onCollapsedChange?.(id, next)
    }

    return (
      <CollapsibleSplit
        {...rest}
        ref={ref}
        panes={panes}
        sizes={currentSizes}
        collapsed={currentCollapsed}
        onSizeChange={handleSizeChange}
        onCollapsedChange={handleCollapsedChange}
        onReset={handleReset}
      />
    )
  },
)
PersistedCollapsibleSplit.displayName = 'PersistedCollapsibleSplit'
