import * as React from 'react'

export const NarrowShell = React.createContext(false)
export const RailPlacement = React.createContext<'top' | 'bottom' | undefined>(undefined)

export function useNarrow<T extends HTMLElement>(ref: React.ForwardedRef<T>, enabled: boolean) {
  const node = React.useRef<T>(null)
  React.useImperativeHandle(ref, () => node.current!, [])
  const [narrow, setNarrow] = React.useState(false)
  React.useEffect(() => {
    if (!enabled || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      setNarrow((entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width) < 768)
    })
    observer.observe(node.current!)
    return () => observer.disconnect()
  }, [enabled])
  return [node, enabled && narrow] as const
}
