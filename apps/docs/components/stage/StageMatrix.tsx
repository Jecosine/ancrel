import { Inline, Stack } from '@ancrel/ui'
import type { ReactNode } from 'react'

export interface StateRowProps {
  /** The state or axis combination this row shows, e.g. `hover`. */
  label: ReactNode
  /** How the state is produced, e.g. `data-state="hover"`. */
  hint?: ReactNode
  children: ReactNode
  className?: string
}

/**
 * One row of a state matrix: the state name on the leading edge, the specimens on the
 * trailing edge. A matrix is a stack of rows, usually inside a `ComponentGallery` cell
 * or directly under a `ShowcaseSection`.
 */
export function StateRow({ label, hint, children, className }: StateRowProps) {
  return <div className={['ac-Stage-stateRow', className].filter(Boolean).join(' ')}>
    <Stack gap="hair">
      <span className="ac-Stage-stateName">{label}</span>
      {hint != null && <span className="ac-Stage-stateHint">{hint}</span>}
    </Stack>
    <Inline>{children}</Inline>
  </div>
}
