import * as React from 'react'
import { ResizeHandle } from './handle.js'
import type { ResizableSplitProps, SideConfig, SplitStorage } from './types.js'
import { computeEffectiveWidths } from './widths.js'

export { ResizeHandle, computeEffectiveWidths }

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

type Side = 'left' | 'right'
const localStorageAdapter = createLocalStorageSplitStorage()
const useClientLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect
const fallbackLeft = { defaultWidth: 264, minWidth: 140, maxWidth: Number.MAX_SAFE_INTEGER }
const fallbackRight = { defaultWidth: 480, minWidth: 160, maxWidth: Number.MAX_SAFE_INTEGER }

function usePreference(side: Side, enabled: boolean, persistKey: string | undefined, storage: SplitStorage | null) {
  const key = enabled && persistKey ? `${persistKey}:${side}` : undefined
  const [record, setRecord] = React.useState<{ key?: string; storage: SplitStorage | null; width?: number }>()
  React.useEffect(() => {
    let width: number | undefined
    if (key && storage) {
      try {
        const read = Number(storage.read(key))
        if (Number.isFinite(read) && read > 0) width = Math.round(read)
      } catch {
        // An injected storage may also be unavailable.
      }
    }
    setRecord({ key, storage, width })
  }, [enabled, key, storage])
  const preferred = record && record.key === key && record.storage === storage ? record.width : undefined
  function save(width?: number) {
    setRecord({ key, storage, width })
    if (key && storage) {
      try {
        // An empty preference follows the configured default again after a reset.
        storage.write(key, width === undefined ? '' : String(width))
      } catch {
        // Keep the preference even when the host rejects the write.
      }
    }
  }
  return { preferred, save }
}

function useContainerWidth(root: React.RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = React.useState(0)
  useClientLayoutEffect(() => {
    const el = root.current!
    function measure() {
      const next = Math.floor(el.getBoundingClientRect().width)
      if (next > 0) setWidth(next)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [root])
  return width
}

function configured(config: SideConfig | undefined, preferred?: number) {
  return config && { requested: preferred ?? config.defaultWidth, min: config.minWidth, max: config.maxWidth }
}

interface SplitLayoutProps extends ResizableSplitProps {
  collapsed?: boolean
  wrapSide?: (side: Side, children: React.ReactNode) => React.ReactNode
}

export const SplitLayout = React.forwardRef<HTMLDivElement, SplitLayoutProps>(function ResizableSplit(
  { left, children, right, leftConfig, rightConfig, minCenterWidth = 360, persistKey,
    storage = localStorageAdapter, onWidthsChange, labels, className, wrapSide, collapsed }, ref,
) {
  const root = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => root.current!, [])
  const id = React.useId()
  const container = useContainerWidth(root)
  const hasLeft = left != null && typeof left !== 'boolean'
  const hasRight = right != null && typeof right !== 'boolean'
  const leftPane = hasLeft && !collapsed ? leftConfig ?? fallbackLeft : undefined
  const rightPane = hasRight && !collapsed ? rightConfig ?? fallbackRight : undefined
  const leftPref = usePreference('left', hasLeft, persistKey, storage)
  const rightPref = usePreference('right', hasRight, persistKey, storage)
  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      if (hasLeft && !leftConfig) console.warn('ResizableSplit expects leftConfig when rendering a left panel.')
      if (hasRight && !rightConfig) console.warn('ResizableSplit expects rightConfig when rendering a right panel.')
    }
  }, [hasLeft, hasRight, leftConfig, rightConfig])

  function layout(side?: Side, next?: number) {
    return computeEffectiveWidths({
      container, minCenter: minCenterWidth,
      left: configured(leftPane, side === 'left' ? next : leftPref.preferred),
      right: configured(rightPane, side === 'right' ? next : rightPref.preferred),
    })
  }
  const effective = layout()
  const leftPx = `${effective.left ?? 0}px`
  const rightPx = `${effective.right ?? 0}px`
  // Also discard a pointer preview if its handle is removed or the workspace changes.
  useClientLayoutEffect(() => {
    root.current!.style.setProperty('--ac-private-split-left', leftPx)
    root.current!.style.setProperty('--ac-private-split-right', rightPx)
  }, [leftPx, rightPx, persistKey, storage, hasLeft, hasRight])

  function preview(side: Side, next: number) {
    const widths = layout(side, next)
    const style = root.current!.style
    if (widths.left !== undefined) style.setProperty('--ac-private-split-left', `${widths.left}px`)
    if (widths.right !== undefined) style.setProperty('--ac-private-split-right', `${widths.right}px`)
  }

  function commit(side: Side, next?: number) {
    const widths = layout(side, next)
    const pref = side === 'left' ? leftPref : rightPref
    pref.save(next)
    onWidthsChange?.({
      ...(widths.left !== undefined && { left: widths.left }),
      ...(widths.right !== undefined && { right: widths.right }),
    })
  }

  function handle(side: Side) {
    const bounds = side === 'left' ? effective.leftBounds! : effective.rightBounds!
    return <ResizeHandle key={persistKey} side={side} value={effective[side]!} {...bounds}
      label={labels?.[`${side}Handle`] ?? `Resize ${side} panel`} controls={`${id}-${side}`}
      onResize={width => preview(side, width)} onCommit={width => commit(side, width)}
      onReset={() => commit(side)} />
  }
  function sidePanel(side: Side, content: React.ReactNode) {
    const pair = <>
      {side === 'right' && handle(side)}
      <div data-pane={side} id={`${id}-${side}`}>{content}</div>
      {side === 'left' && handle(side)}
    </>
    return wrapSide ? wrapSide(side, pair) : pair
  }
  return (
    <div ref={root} data-ac="ResizableSplit" className={['ac-ResizableSplit', className].filter(Boolean).join(' ')}
      style={{ '--ac-private-split-left': leftPx, '--ac-private-split-right': rightPx } as React.CSSProperties}>
      {!collapsed && hasLeft && sidePanel('left', left)}
      <div data-pane="center">{children}</div>
      {!collapsed && hasRight && sidePanel('right', right)}
    </div>
  )
})
SplitLayout.displayName = 'ResizableSplit'
export const ResizableSplit: React.ForwardRefExoticComponent<ResizableSplitProps & React.RefAttributes<HTMLDivElement>> = SplitLayout
