import * as React from 'react'
import { Stack } from '@ancrel/ui'
import { RailPlacement } from '../narrow.js'
import type { ActivityRailProps } from './types.js'

export const ActivityRail = React.forwardRef<HTMLElement, ActivityRailProps>(function ActivityRail(
  { 'aria-label': ariaLabel, items, selectedId, onSelect, footer, showLabels = true, renderLink, formatBadgeLabel },
  ref,
) {
  const placement = React.useContext(RailPlacement)
  const horizontal = placement !== undefined
  const list = React.useRef<HTMLDivElement>(null)
  const [focusedId, setFocusedId] = React.useState<string>()
  const enabled = items.filter(item => !item.disabled)
  const tabStop = [focusedId, selectedId].find(id => enabled.some(item => item.id === id)) ?? enabled[0]?.id

  function handleKey(event: React.KeyboardEvent<HTMLElement>, id: string) {
    const index = enabled.findIndex(item => item.id === id)
    let next: number
    if (!horizontal && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
        const forward = event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
        next = (index + (forward ? 1 : -1) + enabled.length) % enabled.length
        break
      }
      case 'ArrowUp': next = (index + enabled.length - 1) % enabled.length; break
      case 'ArrowDown': next = (index + 1) % enabled.length; break
      case 'Home': next = 0; break
      case 'End': next = enabled.length - 1; break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (!event.repeat) event.currentTarget.click()
        return
      default: return
    }
    event.preventDefault()
    list.current?.querySelectorAll<HTMLElement>('.ac-ActivityRail-item:not([disabled])')[next]?.focus()
  }

  return (
    <nav ref={ref} data-ac="ActivityRail" data-horizontal={horizontal || undefined} data-placement={placement}
      className="ac-ActivityRail" aria-label={ariaLabel}>
      <Stack gap="tight" className="ac-ActivityRail-list" ref={list}>
        {items.map(item => {
          const { badge, label } = item
          const accessibleName = badge === undefined ? label
            : formatBadgeLabel?.(item) ?? `${label} (${badge === 'dot' ? 'new' : badge})`
          const children = <>
            <span className="ac-ActivityRail-icon" aria-hidden="true">
              {item.icon}
              {badge !== undefined && <span className="ac-ActivityRail-badge" data-dot={badge === 'dot' || undefined}>
                {badge === 'dot' ? null : badge > 99 ? '99+' : badge}
              </span>}
            </span>
            {(horizontal || showLabels) && <span aria-hidden="true">{label}</span>}
            <span className="ac-ActivityRail-name">{accessibleName}</span>
          </>
          const props = {
            className: 'ac-ActivityRail-item',
            'aria-current': selectedId === item.id ? 'page' as const : undefined,
            tabIndex: tabStop === item.id ? 0 : -1,
            onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => handleKey(event, item.id),
            children,
          }
          return <div key={item.id} onFocus={() => setFocusedId(item.id)}
            onClick={event => { if (!item.disabled) onSelect?.(item.id, event) }}>
            {item.href && !item.disabled
              ? renderLink ? renderLink({ ...props, href: item.href }) : <a {...props} href={item.href} />
              : <button {...props} type="button" disabled={item.disabled} />}
          </div>
        })}
      </Stack>
      {footer != null && <div className="ac-ActivityRail-footer">{footer}</div>}
    </nav>
  )
})
ActivityRail.displayName = 'ActivityRail'
