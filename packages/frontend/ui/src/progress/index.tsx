import * as React from 'react'
import type { ProgressProps } from './types.js'

export const Progress = React.forwardRef<HTMLProgressElement, ProgressProps>(function Progress(
  { value, max = 100, label, indeterminate = false, className }, ref,
) {
  const id = React.useId()
  const limit = Number.isFinite(max) && max > 0 ? max : 100
  const current = indeterminate || value === undefined || !Number.isFinite(value)
    ? undefined : Math.min(limit, Math.max(0, value))

  return <div data-ac="Progress" className={className ? `ac-Progress ${className}` : 'ac-Progress'}>
    <div className="ac-ProgressCaption">
      <label htmlFor={id}>{label}</label>
      {current !== undefined && <span className="ac-ProgressPercent" aria-hidden="true">
        {Math.round(current / limit * 100)}%
      </span>}
    </div>
    <progress className="ac-ProgressBar" ref={ref} id={id} role="progressbar" aria-label={label}
      max={limit} value={current} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={current} />
  </div>
})
