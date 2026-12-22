import * as React from 'react'
import { useControllableState } from '../internal/index.js'
import type {
  CollapsibleSplitProps,
  SplitCollapsed,
  SplitPane,
  SplitPaneKey,
  SplitSizes,
} from './types.js'

export type * from './types.js'

const useClientLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect
const FALLBACK_SIZE = 320
const activeDrag = new WeakMap<Document, () => void>()

interface Bubble {
  first: boolean
  second: boolean
}

function defaultsOf(panes: readonly [SplitPane, SplitPane], configured?: SplitSizes): SplitSizes {
  return configured ?? {
    first: panes[0].defaultSize ?? FALLBACK_SIZE,
    second: panes[1].defaultSize ?? FALLBACK_SIZE,
  }
}

function initialCollapsed(panes: readonly [SplitPane, SplitPane], configured?: SplitCollapsed): Bubble {
  return {
    first: configured?.first ?? panes[0].defaultCollapsed ?? false,
    second: configured?.second ?? panes[1].defaultCollapsed ?? false,
  }
}

interface Layout {
  first: number
  second: number
  min: number
  max: number
}

/**
 * Resolve the first pane size along the split axis against the measured container.
 * Both minimums always win over maximums and the second pane receives the remainder.
 */
export function computeCollapsibleSplitLayout(
  available: number,
  requestedFirst: number,
  panes: readonly [SplitPane, SplitPane],
  requestedSecond?: number,
): Layout {
  const total = available > 0
    ? available
    : Math.max(0, Math.round(requestedFirst) + Math.round(requestedSecond ?? panes[1].defaultSize ?? FALLBACK_SIZE))
  let minFirst = Math.max(0, panes[0].minSize ?? 0)
  let minSecond = Math.max(0, panes[1].minSize ?? 0)
  if (minFirst + minSecond > total) {
    if (minFirst + minSecond === 0) {
      minFirst = 0
      minSecond = 0
    } else {
      const ratio = total / (minFirst + minSecond)
      minFirst = Math.floor(minFirst * ratio)
      minSecond = total - minFirst
    }
  }
  const maxFirst = panes[0].maxSize ?? total
  const maxSecond = panes[1].maxSize ?? total
  let low = Math.ceil(Math.max(minFirst, total - maxSecond))
  let high = Math.floor(Math.min(maxFirst, total - minSecond))
  if (low > high) {
    // Keep the minimums when maximums cannot be satisfied together.
    low = Math.ceil(minFirst)
    high = Math.floor(Math.min(total, Math.max(low, total - minSecond)))
  }
  if (high < low) high = low
  const first = Math.max(low, Math.min(high, Math.round(requestedFirst)))
  return { first, second: total - first, min: low, max: high }
}

function useAxisSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = React.useState({ width: 0, height: 0 })
  useClientLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const view = node.ownerDocument.defaultView
    function measure() {
      const rect = node!.getBoundingClientRect()
      setSize(previous => (
        previous.width === rect.width && previous.height === rect.height
          ? previous
          : { width: rect.width, height: rect.height }
      ))
    }
    measure()
    const observer = view?.ResizeObserver ? new view.ResizeObserver(measure) : undefined
    observer?.observe(node)
    view?.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      view?.removeEventListener('resize', measure)
    }
  }, [ref])
  return size
}

function ChevronIcon() {
  return (
    <svg className="ac-CollapsibleSplit-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  )
}

export const CollapsibleSplit = /* @__PURE__ */ React.forwardRef<HTMLDivElement, CollapsibleSplitProps>(function CollapsibleSplit(
  {
    label,
    orientation = 'horizontal',
    panes,
    sizes,
    defaultSizes,
    collapsed,
    defaultCollapsed,
    onSizeChange,
    onCollapsedChange,
    onReset,
    renderHeader,
    collapseMode = 'none',
    separatorLabel = 'Resize panes',
    className,
  },
  ref,
) {
  const root = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => root.current!, [])
  const id = React.useId()
  const measured = useAxisSize(root)
  const total = orientation === 'horizontal' ? measured.width : measured.height

  const defaults = React.useMemo(() => defaultsOf(panes, defaultSizes), [panes, defaultSizes])
  const [localSizes, setLocalSizes] = React.useState<SplitSizes>(defaults)
  const [previewFirst, setPreviewFirst] = React.useState<number | undefined>(undefined)
  const [localCollapsed, setLocalCollapsed] = useControllableState<SplitCollapsed>(
    'CollapsibleSplit', collapsed, initialCollapsed(panes, defaultCollapsed),
  )
  const isFirstCollapsed = localCollapsed.first === true
  const isSecondCollapsed = localCollapsed.second === true
  const anyCollapsed = isFirstCollapsed || isSecondCollapsed

  const controlledSizes = sizes !== undefined
  const requested = sizes ?? localSizes
  const layout = computeCollapsibleSplitLayout(total, previewFirst ?? requested.first, panes, requested.second)
  const firstPx = `${layout.first}px`

  // Keep a stable reference for pointer handlers registered on window.
  const live = React.useRef({ layout, total, panes, requested })
  useClientLayoutEffect(() => { live.current = { layout, total, panes, requested } }, [layout, total, panes, requested])

  const cancelDrag = React.useRef<() => void>(undefined)
  useClientLayoutEffect(() => () => cancelDrag.current?.(), [])

  const toggleRefs = React.useRef<Record<SplitPaneKey, HTMLButtonElement | null>>({ first: null, second: null })
  const contentRefs = React.useRef<Record<SplitPaneKey, HTMLDivElement | null>>({ first: null, second: null })

  function setCollapsed(key: SplitPaneKey, next: boolean) {
    setLocalCollapsed({ ...localCollapsed, [key]: next })
    onCollapsedChange?.(key, next)
  }

  function toggle(key: SplitPaneKey) {
    const pane = panes[key === 'first' ? 0 : 1]
    if (pane.collapsible === false) return
    setCollapsed(key, !(localCollapsed[key] === true))
  }

  function commitFirst(nextFirst: number, reset = false) {
    const next = computeCollapsibleSplitLayout(live.current.total, nextFirst, live.current.panes, live.current.requested.second)
    const value = { first: next.first, second: next.second }
    if (reset) {
      if (!controlledSizes) setLocalSizes(defaults)
      const resetLayout = computeCollapsibleSplitLayout(live.current.total, defaults.first, live.current.panes, defaults.second)
      onSizeChange?.({ first: resetLayout.first, second: resetLayout.second })
      onReset?.()
    } else {
      if (!controlledSizes) setLocalSizes(value)
      onSizeChange?.(value)
    }
    setPreviewFirst(undefined)
  }

  function resetSize() {
    commitFirst(defaults.first, true)
  }

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return
    const handle = event.currentTarget
    const doc = handle.ownerDocument
    const win = doc.defaultView!
    activeDrag.get(doc)?.()
    event.preventDefault()
    handle.focus()
    const { pointerId, clientX, clientY } = event
    const origin = orientation === 'horizontal' ? clientX : clientY
    const startLayout = live.current.layout
    try {
      handle.setPointerCapture?.(pointerId)
    } catch {
      // Window listeners still complete the gesture when capture is unavailable.
    }
    let latest = startLayout.first
    let finished = false
    const body = doc.body.style
    const previous = { cursor: body.cursor, userSelect: body.userSelect, webkitUserSelect: body.webkitUserSelect }
    body.cursor = orientation === 'horizontal' ? 'col-resize' : 'row-resize'
    body.userSelect = body.webkitUserSelect = 'none'

    function move(moveEvent: PointerEvent) {
      if (moveEvent.pointerId !== pointerId) return
      const position = orientation === 'horizontal' ? moveEvent.clientX : moveEvent.clientY
      latest = computeCollapsibleSplitLayout(live.current.total, startLayout.first + (position - origin), live.current.panes, live.current.requested.second).first
      setPreviewFirst(latest)
    }
    function release() {
      win.removeEventListener('pointermove', move)
      win.removeEventListener('pointerup', endPointer)
      win.removeEventListener('pointercancel', endPointer)
      win.removeEventListener('blur', finish)
      handle.removeEventListener('lostpointercapture', endPointer)
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId)
      body.cursor = previous.cursor
      body.userSelect = previous.userSelect
      body.webkitUserSelect = previous.webkitUserSelect
      activeDrag.delete(doc)
      cancelDrag.current = undefined
    }
    function finish() {
      if (finished) return
      finished = true
      release()
      commitFirst(latest)
    }
    function endPointer(endEvent: PointerEvent) {
      if (endEvent.pointerId === pointerId) finish()
    }
    win.addEventListener('pointermove', move)
    win.addEventListener('pointerup', endPointer)
    win.addEventListener('pointercancel', endPointer)
    win.addEventListener('blur', finish)
    handle.addEventListener('lostpointercapture', endPointer)
    activeDrag.set(doc, finish)
    cancelDrag.current = release
  }

  function keyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (anyCollapsed) return
    const step = event.shiftKey ? 48 : 16
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        if (orientation !== 'horizontal') return
        next = layout.first - step
        break
      case 'ArrowRight':
        if (orientation !== 'horizontal') return
        next = layout.first + step
        break
      case 'ArrowUp':
        if (orientation !== 'vertical') return
        next = layout.first - step
        break
      case 'ArrowDown':
        if (orientation !== 'vertical') return
        next = layout.first + step
        break
      case 'Home':
        next = layout.min
        break
      case 'End':
        next = layout.max
        break
      case 'Enter':
      case '0':
        event.preventDefault()
        resetSize()
        return
      default:
        return
    }
    event.preventDefault()
    const clamped = Math.max(layout.min, Math.min(layout.max, next))
    commitFirst(clamped)
  }

  // If a controlled collapse hides the pane that owns focus, return focus to its toggle.
  React.useEffect(() => {
    const doc = root.current?.ownerDocument
    if (!doc) return
    for (const key of ['first', 'second'] as const) {
      if (!(localCollapsed[key] === true)) continue
      const content = contentRefs.current[key]
      const active = doc.activeElement
      if (content && active instanceof Node && content.contains(active)) toggleRefs.current[key]?.focus()
    }
  }, [localCollapsed])

  const stacked = collapseMode === 'container' && total > 0
    && total < (panes[0].minSize ?? 0) + (panes[1].minSize ?? 0)

  function renderPane(key: SplitPaneKey, index: 0 | 1) {
    const pane = panes[index]
    const collapsedPane = localCollapsed[key] === true
    const titleId = `${id}-${key}-title`
    const controlsId = `${id}-${key}-content`
    const header = renderHeader ? renderHeader({
      pane, collapsed: collapsedPane, toggle: () => toggle(key), controlsId, titleId,
    }) : (
      <div className="ac-CollapsibleSplit-header">
        {pane.collapsible === false ? (
          <span className="ac-CollapsibleSplit-toggle ac-CollapsibleSplit-toggle--static">
            {pane.icon != null && <span className="ac-CollapsibleSplit-icon" aria-hidden="true">{pane.icon}</span>}
            <span id={titleId} className="ac-CollapsibleSplit-title">{pane.title}</span>
          </span>
        ) : (
          <button
            type="button"
            ref={node => { toggleRefs.current[key] = node }}
            className="ac-CollapsibleSplit-toggle"
            aria-expanded={!collapsedPane}
            aria-controls={controlsId}
            onClick={() => toggle(key)}
          >
            <ChevronIcon />
            {pane.icon != null && <span className="ac-CollapsibleSplit-icon" aria-hidden="true">{pane.icon}</span>}
            <span id={titleId} className="ac-CollapsibleSplit-title">{pane.title}</span>
          </button>
        )}
        {pane.meta != null && <span className="ac-CollapsibleSplit-meta">{pane.meta}</span>}
        {pane.actions != null && <div className="ac-CollapsibleSplit-actions">{pane.actions}</div>}
      </div>
    )

    return (
      <section
        key={pane.id}
        className="ac-CollapsibleSplit-pane"
        data-pane={key}
        data-collapsed={collapsedPane ? 'true' : undefined}
        aria-labelledby={titleId}
      >
        {header}
        <div
          ref={node => { contentRefs.current[key] = node }}
          id={controlsId}
          role={renderHeader ? 'region' : undefined}
          aria-labelledby={renderHeader ? titleId : undefined}
          className="ac-CollapsibleSplit-content"
          tabIndex={collapsedPane ? -1 : 0}
          hidden={collapsedPane}
        >
          {pane.children}
        </div>
      </section>
    )
  }

  return (
    <div
      ref={root}
      data-ac="CollapsibleSplit"
      data-orientation={orientation}
      data-collapse-mode={collapseMode}
      data-stacked={stacked ? 'true' : undefined}
      aria-label={label}
      role={label ? 'group' : undefined}
      className={['ac-CollapsibleSplit', className].filter(Boolean).join(' ')}
      style={{ '--ac-private-split-first': firstPx } as React.CSSProperties}
      data-first={isFirstCollapsed ? 'collapsed' : 'open'}
      data-second={isSecondCollapsed ? 'collapsed' : 'open'}
    >
      {renderPane('first', 0)}
      <div
        className="ac-CollapsibleSplit-separator"
        data-ac="CollapsibleSplitSeparator"
        role="separator"
        tabIndex={anyCollapsed || stacked ? -1 : 0}
        hidden={anyCollapsed || stacked}
        aria-orientation={orientation === 'horizontal' ? 'vertical' : 'horizontal'}
        aria-label={separatorLabel}
        aria-controls={`${id}-first-content`}
        aria-valuenow={layout.first}
        aria-valuemin={layout.min}
        aria-valuemax={layout.max}
        onPointerDown={startDrag}
        onKeyDown={keyDown}
        onDoubleClick={resetSize}
      />
      {renderPane('second', 1)}
    </div>
  )
})
