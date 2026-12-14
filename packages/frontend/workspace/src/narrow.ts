import * as React from 'react'

export const NarrowShell = React.createContext(false)
export const RailPlacement = React.createContext<'top' | 'bottom' | undefined>(undefined)
const layoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect

// Match the initial border box on every subsequent observation. Keep the last
// usable size while a parent is hidden and commit at most once per frame.
export function useContainerSize(
  ref: React.RefObject<HTMLElement | null>, enabled = true, beforeResize?: (width: number) => void,
) {
  const [size, setSize] = React.useState<number>()
  const before = React.useRef(beforeResize)
  layoutEffect(() => { before.current = beforeResize })
  layoutEffect(() => {
    const node = ref.current
    if (!node || !enabled) return
    const view = node.ownerDocument.defaultView!
    let frame: number | undefined
    let pending: number | undefined
    let last: number | undefined
    function measure() {
      frame = undefined
      const width = pending ?? node!.getBoundingClientRect().width
      if (width <= 0 || width === last) return
      last = width
      before.current?.(width)
      setSize(width)
    }
    function schedule(width?: number) {
      pending = width
      if (frame === undefined) frame = view.requestAnimationFrame(measure)
    }
    const resize = () => schedule()
    measure()
    const observer = view.ResizeObserver && new view.ResizeObserver(entries => {
      schedule(entries[0]?.borderBoxSize?.[0]?.inlineSize)
    })
    if (observer) observer.observe(node, { box: 'border-box' })
    else view.addEventListener('resize', resize)
    return () => {
      if (frame !== undefined) view.cancelAnimationFrame(frame)
      observer?.disconnect()
      view.removeEventListener('resize', resize)
    }
  }, [ref, enabled])
  return size
}

export function useNarrow<T extends HTMLElement>(ref: React.ForwardedRef<T>, enabled: boolean, breakpoint = 768) {
  const node = React.useRef<T>(null)
  React.useImperativeHandle(ref, () => node.current!, [])
  const width = useContainerSize(node, enabled)
  return [node, enabled && width !== undefined && width < breakpoint] as const
}
