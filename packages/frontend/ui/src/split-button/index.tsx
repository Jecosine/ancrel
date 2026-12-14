import * as React from 'react'
import { Button } from '../button/index.js'
import type { ButtonProps } from '../button/types.js'
import { Popover } from '../popover/index.js'

export interface SplitButtonItem {
  id: string
  label: React.ReactNode
  description?: React.ReactNode
  icon?: React.ReactNode
  disabled?: boolean
  onSelect(): void
}

export interface SplitButtonProps extends Omit<ButtonProps, 'loading'> {
  items: readonly SplitButtonItem[]
  busy?: boolean
  menuLabel?: string
}

export const SplitButton = React.forwardRef<HTMLButtonElement, SplitButtonProps>(function SplitButton(
  { busy, disabled, items, menuLabel = 'More actions', size, variant = 'secondary', ...props }, ref,
) {
  const [open, setOpen] = React.useState(false)
  const locked = !!(busy || disabled)
  React.useEffect(() => { if (locked) setOpen(false) }, [locked])
  return <span className="ac-SplitButton" data-ac="SplitButton">
    <Button {...props} ref={ref} size={size} variant={variant} loading={busy} disabled={locked} />
    <Popover aria-label={menuLabel} open={!locked && open} onOpenChange={setOpen}
      trigger={<Button className="ac-SplitButton-trigger" aria-label={menuLabel} size={size}
        variant={variant} disabled={locked || !items.length} onClick={event => event.currentTarget.focus()}>
        <svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </Button>}>
      <div className="ac-SplitButton-items">
        {items.map(item => <Button key={item.id} variant="ghost" leadingIcon={item.icon}
          disabled={locked || item.disabled} onClick={() => {
            setOpen(false)
            item.onSelect()
          }}>
          <span>{item.label}{item.description != null &&
            <span className="ac-SplitButton-description">{item.description}</span>}</span>
        </Button>)}
      </div>
    </Popover>
  </span>
})
