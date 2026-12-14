import * as React from 'react'

interface Restoration {
  width: number
  offsets: Map<Element, number>
  focus: Element | null
  frame?: number
  limited?: number
  observer?: ResizeObserver
}

// The old offset can briefly be outside the scroll range during reflow.
function clamped(node: Element, top: number) {
  return node.scrollTop < top && node.clientHeight > 0 && node.scrollTop + node.clientHeight >= node.scrollHeight
}

// WebKit can overshoot the field when the layout folds. Keep the snapshot
// if the field is visible or above the pane, even after the commit.
function protectFocus(main: HTMLElement, focus: Element | null) {
  if (!focus || focus !== main.ownerDocument.activeElement || !main.contains(focus)) return false
  const field = focus.getBoundingClientRect()
  return !field.height || field.top < main.getBoundingClientRect().bottom
}

// WebKit can reveal a focused editor again after the breakpoint commit.
export function useReadingPosition(root: React.RefObject<HTMLDivElement | null>,
  active: React.RefObject<HTMLElement | null>, breakpoint: number) {
  const measuring = React.useRef<'viewport' | 'container' | null>(null)
  const stable = React.useRef(new WeakMap<Element, number>())
  const scroller = React.useRef<Element | null>(null)
  const pending = React.useRef<Restoration | null>(null)
  const stop = React.useCallback(() => {
    pending.current?.observer?.disconnect()
    const frame = pending.current?.frame
    if (frame !== undefined) root.current?.ownerDocument.defaultView?.cancelAnimationFrame(frame)
    pending.current = null
    measuring.current = null
  }, [root])
  React.useEffect(() => {
    const shell = root.current!
    const view = shell.ownerDocument.defaultView!
    function remember(event: Event) {
      if (pending.current) return
      const node = event.target
      const main = active.current
      if (node instanceof view.Element && main?.contains(node)) {
        if (measuring.current && (node !== main || main.scrollTop <= 0 ||
          protectFocus(main, main.ownerDocument.activeElement))) return
        if (!clamped(node, stable.current.get(node) ?? 0)) stable.current.set(node, node.scrollTop)
        scroller.current = node
      }
    }
    // Real input supersedes a pending reveal or clamp correction.
    function onKeyDown(event: KeyboardEvent) {
      if (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return
      const target = event.target
      if (target instanceof view.HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return
      stop()
    }
    const inputs = ['wheel', 'touchstart', 'pointerdown']
    for (const type of inputs) shell.addEventListener(type, stop, { capture: true, passive: true })
    shell.addEventListener('keydown', onKeyDown, true)
    shell.addEventListener('scroll', remember, true)
    return () => {
      for (const type of inputs) shell.removeEventListener(type, stop, true)
      shell.removeEventListener('keydown', onKeyDown, true)
      shell.removeEventListener('scroll', remember, true)
      stop()
    }
  }, [root, active, stop])
  function start(viewport: boolean) {
    // A script may have just set scrollTop. A viewport event can also arrive
    // after the observer queued a measurement but before the scroll event.
    const main = active.current
    if (measuring.current === 'viewport') return
    // An observer can see the last positive offset before reflow resets it
    // to zero. Only the viewport snapshot precedes a focused field's reveal.
    if (main && !pending.current && main.scrollTop > 0 && !clamped(main, stable.current.get(main) ?? 0) &&
      (viewport || !protectFocus(main, main.ownerDocument.activeElement))) {
      stable.current.set(main, main.scrollTop)
    }
    measuring.current = viewport ? 'viewport' : 'container'
  }
  function measure(width: number, previous?: number) {
    measuring.current = null
    if (width <= 0 || width === previous) return
    const main = active.current
    if (!main) return
    const focus = main.ownerDocument.activeElement
    const crossed = (width < breakpoint) !== (previous !== undefined && previous < breakpoint)
    if (!pending.current && !crossed && (previous === undefined || !main.contains(focus))) return
    const offsets = pending.current?.offsets ?? new Map<Element, number>()
    if (!offsets.has(main)) offsets.set(main, stable.current.get(main) ?? main.scrollTop)
    const nested = scroller.current
    if (nested && nested !== main && main.contains(nested) && !offsets.has(nested)) {
      offsets.set(nested, stable.current.get(nested) ?? nested.scrollTop)
    }
    for (let parent = main.parentElement; parent; parent = parent.parentElement) {
      if (parent.scrollTop && !offsets.has(parent)) offsets.set(parent, parent.scrollTop)
    }
    stop()
    // Do not arm a zero restoration on narrow hydration. The first scroll
    // can land between that commit and its first animation frame.
    if (previous === undefined && !Array.from(offsets.values()).some(Boolean)) return
    pending.current = { width, offsets, focus }
    restore(pending.current)
  }
  function restore(position: Restoration) {
    const main = active.current
    if (!main?.isConnected) {
      stop()
      return
    }
    for (const [node, top] of position.offsets) {
      if (!node.isConnected || node.scrollTop === top) continue
      if (node === main && main.scrollTop > 0 && main.scrollTop !== position.limited &&
        !clamped(main, top) && !protectFocus(main, position.focus)) {
        // A script can move the reading position during an earlier resize.
        position.offsets.set(main, main.scrollTop)
      } else {
        node.scrollTop = top
        if (node === main && clamped(main, top)) position.limited = main.scrollTop
      }
    }
  }
  function commit(width: number) {
    const position = pending.current
    if (position?.width !== width) return
    const main = active.current!
    const view = main.ownerDocument.defaultView!
    // Guard the actual layout change, even when rendering took several frames.
    const settle = (remaining: number) => {
      if (position !== pending.current) return
      restore(position)
      if (position !== pending.current) return
      if (remaining) {
        position.frame = view.requestAnimationFrame(() => settle(remaining - 1))
        return
      }
      // A temporarily short article cannot accept the saved offset. Wait
      // for a real size change without polling an indefinitely short pane.
      if (view.ResizeObserver && clamped(main, position.offsets.get(main)!)) {
        if (position.observer) return
        position.observer = new view.ResizeObserver(() => settle(0))
        position.observer.observe(main)
        for (const child of main.children) position.observer.observe(child)
        return
      }
      position.observer?.disconnect()
      for (const [node, top] of position.offsets) stable.current.set(node, top)
      pending.current = null
    }
    settle(2)
  }
  return { start, measure, commit }
}
