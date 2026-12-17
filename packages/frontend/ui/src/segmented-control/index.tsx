import * as React from 'react'
import { useControllableState } from '../internal/index.js'
import { enabledRadios, rovingTarget } from '../shared/roving.js'
import type { SegmentedControlProps } from './types.js'

function SegmentedControlImpl<T extends string = string>(
  {
    options, value, defaultValue, onValueChange, size = 'md', fullWidth = false, className, onKeyDown, ...props
  }: SegmentedControlProps<T>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  const [current, change] = useControllableState<T | undefined>('SegmentedControl', value, defaultValue, next => {
    if (next !== undefined) onValueChange?.(next)
  })
  const selected = options.find(option => option.value === current && !option.disabled)
  // Roving tab stop: the checked radio, or the first enabled one while nothing is checked.
  const tabStop = selected?.value ?? options.find(option => !option.disabled)?.value

  function handleKey(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    const radios = enabledRadios(event.currentTarget)
    const index = radios.indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    const next = rovingTarget(event, index, radios.length)
    if (next === undefined) return
    event.preventDefault()
    // Like native radios, moving focus selects.
    radios[next]?.focus()
    radios[next]?.click()
  }

  return (
    <div {...props} ref={ref} role="radiogroup" data-ac="SegmentedControl" data-size={size}
      data-full-width={fullWidth || undefined}
      className={className ? `ac-SegmentedControl ${className}` : 'ac-SegmentedControl'} onKeyDown={handleKey}>
      {options.map(option => (
        <button key={option.value} type="button" role="radio" className="ac-SegmentedControlItem"
          aria-checked={option.value === selected?.value} disabled={option.disabled}
          tabIndex={option.value === tabStop && !option.disabled ? 0 : -1}
          data-value={option.value}
          onClick={() => { if (option.value !== current) change(option.value) }}>
          {option.icon != null && <span className="ac-SegmentedControlIcon" aria-hidden="true">{option.icon}</span>}
          <span className="ac-SegmentedControlLabel">{option.label}</span>
        </button>
      ))}
    </div>
  )
}

type SegmentedControlComponent = {
  <T extends string = string>(props: SegmentedControlProps<T> & React.RefAttributes<HTMLDivElement>): React.ReactElement | null
  displayName?: string
}

export const SegmentedControl = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ React.forwardRef(SegmentedControlImpl), { displayName: 'SegmentedControl' },
) as SegmentedControlComponent
