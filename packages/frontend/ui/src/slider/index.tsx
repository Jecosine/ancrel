import * as React from 'react'
import { useControllableState } from '../internal/index.js'
import { useFieldControl } from '../field/context.js'
import type { SliderProps } from './types.js'

const percent = (value: number, min: number, max: number) =>
  max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0

export const Slider = React.forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    value, defaultValue, onValueChange, min = 0, max = 100, step = 1, label, formatValue, valueLabel,
    showValue = false, layout = 'stacked', className, disabled, ...props
  },
  ref,
) {
  const control = useFieldControl(props)
  const generated = React.useId()
  const id = control.id ?? generated
  // A native range input starts at the midpoint of its range.
  const [current, change] = useControllableState<number>('Slider', value, defaultValue ?? (min + max) / 2, onValueChange)
  const text = valueLabel ?? (formatValue ? formatValue(current) : String(current))
  const hasHeader = label != null || showValue
  // `--ac-slider-pct` is the documented hook for host styling; the stylesheet reads its private twin.
  const fill = `${percent(current, min, max)}%`
  const style = { '--ac-slider-pct': fill, '--ac-private-slider-pct': fill } as React.CSSProperties

  return (
    <div className={className ? `ac-Slider ${className}` : 'ac-Slider'} data-ac="Slider"
      data-layout={layout} data-disabled={disabled || undefined} style={style}>
      {hasHeader && layout === 'inline' && label != null && <label className="ac-SliderLabel" htmlFor={id}>{label}</label>}
      {hasHeader && layout === 'stacked' && (
        <div className="ac-SliderHeader">
          {label != null && <label className="ac-SliderLabel" htmlFor={id}>{label}</label>}
          {showValue && <output className="ac-SliderValue" htmlFor={id}>{text}</output>}
        </div>
      )}
      <input {...props} {...control} id={id} ref={ref} type="range" className="ac-SliderInput"
        min={min} max={max} step={step} value={current} disabled={disabled}
        aria-valuetext={formatValue || valueLabel != null ? (typeof text === 'string' ? text : undefined) : props['aria-valuetext']}
        onChange={event => change(event.currentTarget.valueAsNumber)} />
      {layout === 'inline' && showValue && <output className="ac-SliderValue" htmlFor={id}>{text}</output>}
    </div>
  )
})
Slider.displayName = 'Slider'
