import * as React from 'react'
import { Portal } from './index.js'

export type TriggerProps = React.HTMLAttributes<HTMLElement>

// Native anchor positioning keeps the panel attached during layout, scroll and zoom.
// On older engines the same CSS places it relative to an in-flow anchor container.
export function Anchor({ anchorRef, open, trigger, panel }: {
  anchorRef: React.RefObject<HTMLSpanElement | null>
  open: boolean
  trigger: React.ReactElement
  panel: (style: React.CSSProperties) => React.ReactNode
}) {
  const id = React.useId().replace(/[^a-zA-Z0-9-]/g, char => '_' + char.charCodeAt(0) + '_')
  const name = '--ac-anchor-' + id
  const [host, setHost] = React.useState<HTMLSpanElement | null>(null)
  const attach = React.useCallback((node: HTMLSpanElement | null) => {
    anchorRef.current = node
    setHost(node)
  }, [anchorRef])
  const native = typeof CSS !== 'undefined' && CSS.supports('anchor-name: --ac-anchor') && CSS.supports('top: anchor(bottom)')
  return <span className="ac-Anchor" ref={attach} style={{ anchorName: name }}>
    {trigger}
    {open && host && <Portal scopeRef={anchorRef} container={native ? undefined : host}>
      {panel({ positionAnchor: name })}
    </Portal>}
  </span>
}
