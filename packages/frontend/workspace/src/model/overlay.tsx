import * as React from 'react'
import { BottomSheet, Popover, type ButtonProps } from '@ancrel/ui'

function subscribe(notify: () => void) {
  window.addEventListener('resize', notify)
  return () => window.removeEventListener('resize', notify)
}
export function useMobile() {
  return React.useSyncExternalStore(
    subscribe,
    () => window.innerWidth < 768,
    () => false,
  )
}

export function ModelOverlay({
  open,
  change,
  title,
  trigger,
  children,
  full,
  mobile,
}: {
  open: boolean
  change(next: boolean): void
  title: string
  trigger: React.ReactElement<ButtonProps>
  children: React.ReactNode
  full: boolean
  mobile: boolean
}) {
  const host = React.useRef<HTMLSpanElement>(null)
  const [expanded, expand] = React.useState(false)
  const wasOpen = React.useRef(false)
  React.useEffect(() => {
    if (!open) {
      expand(false)
      if (wasOpen.current) host.current?.querySelector('button')?.focus()
    }
    wasOpen.current = open
  }, [open])
  return (
    <span className="ac-ModelAnchor" ref={host}>
      {mobile ? (
        <>
          {React.cloneElement(trigger, {
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            onClick: () => change(true),
          })}
          <BottomSheet
            title={title}
            open={open}
            onOpenChange={change}
            detents={['half', 'full']}
            detent={expanded || full ? 'full' : 'half'}
            onDetentChange={(v) => expand(v === 'full')}
          >
            {children}
          </BottomSheet>
        </>
      ) : (
        <Popover
          aria-label={title}
          className="ac-ModelOverlay"
          open={open}
          onOpenChange={change}
          trigger={trigger}
        >
          {children}
        </Popover>
      )}
    </span>
  )
}
