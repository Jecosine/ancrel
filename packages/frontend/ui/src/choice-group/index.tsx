import * as React from 'react'
import { useControllableState } from '../internal/index.js'
import { enabledRadios, rovingTarget } from '../shared/roving.js'
import type { ChoiceGroupProps, ChoiceGroupSingleProps } from './types.js'

const none: readonly string[] = []

// The public union is discriminated by `type`; inside, one loose shape serves both modes.
type Loose<T extends string> = Omit<ChoiceGroupSingleProps<T>, 'type' | 'value' | 'defaultValue' | 'onValueChange'> & {
  type?: 'single' | 'multiple'
  value?: T | readonly T[]
  defaultValue?: T | readonly T[]
  onValueChange?(value: T & T[]): void
}

function ChoiceGroupImpl<T extends string = string>(props: ChoiceGroupProps<T>, ref: React.ForwardedRef<HTMLDivElement>) {
  const {
    options, columns = 'auto', className, onKeyDown, type = 'single',
    value, defaultValue, onValueChange, ...rest
  } = props as Loose<T>
  const multiple = type === 'multiple'
  const prefix = React.useId()
  // Both modes share one state slot holding a list, so a mode switch never changes the hook order.
  const asList = (v: unknown): readonly T[] | undefined => v === undefined ? undefined : Array.isArray(v) ? v : [v as T]
  const [current, change] = useControllableState<readonly T[]>(
    'ChoiceGroup', asList(value), asList(defaultValue) ?? (none as readonly T[]),
    next => {
      if (multiple) onValueChange?.([...next] as T & T[])
      else if (next.length) onValueChange?.(next[0] as T & T[])
    },
  )
  const chosen = new Set(current)
  const selected = multiple ? undefined : options.find(o => chosen.has(o.value) && !o.disabled)
  const tabStop = selected?.value ?? options.find(o => !o.disabled)?.value

  function handleKey(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented || multiple) return
    const radios = enabledRadios(event.currentTarget)
    const index = radios.indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    const next = rovingTarget(event, index, radios.length)
    if (next === undefined) return
    event.preventDefault()
    radios[next]?.focus()
    radios[next]?.click()
  }

  return (
    <div {...rest} ref={ref} role={multiple ? 'group' : 'radiogroup'} data-ac="ChoiceGroup"
      data-type={type} data-columns={columns}
      className={className ? `ac-ChoiceGroup ${className}` : 'ac-ChoiceGroup'} onKeyDown={handleKey}>
      {options.map((option, index) => {
        const on = chosen.has(option.value)
        const descriptionId = option.description != null ? `${prefix}-${index}-description` : undefined
        return (
          <button key={option.value} type="button" className="ac-ChoiceGroupItem" disabled={option.disabled}
            data-value={option.value} data-selected={on || undefined}
            aria-describedby={descriptionId}
            {...(multiple
              ? { 'aria-pressed': on }
              : { role: 'radio', 'aria-checked': option.value === selected?.value, tabIndex: option.value === tabStop && !option.disabled ? 0 : -1 })}
            onClick={() => {
              if (multiple) change(on ? current.filter(v => v !== option.value) : [...current, option.value])
              else if (!on) change([option.value])
            }}>
            {option.leading != null && <span className="ac-ChoiceGroupLeading" aria-hidden="true">{option.leading}</span>}
            <span className="ac-ChoiceGroupBody">
              <span className="ac-ChoiceGroupLabel">{option.label}</span>
              {descriptionId && <span className="ac-ChoiceGroupDescription" id={descriptionId}>{option.description}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

type ChoiceGroupComponent = {
  <T extends string = string>(props: ChoiceGroupProps<T> & React.RefAttributes<HTMLDivElement>): React.ReactElement | null
  displayName?: string
}

export const ChoiceGroup = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ React.forwardRef(ChoiceGroupImpl), { displayName: 'ChoiceGroup' },
) as ChoiceGroupComponent
