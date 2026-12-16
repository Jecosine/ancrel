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
  detent,
  setDetent,
  mobile,
  variant = 'palette',
}: {
  open: boolean
  change(next: boolean): void
  title: string
  trigger: React.ReactElement<ButtonProps>
  children: React.ReactNode
  detent: 'half' | 'full'
  setDetent(value: 'half' | 'full'): void
  mobile: boolean
  /** `'palette'` keeps the Picker's edge-to-edge command-palette surface (its own
   *  scroll region supplies the inset); `'panel'` gives the popover comfortable
   *  padding and an unclipped focus ring, for forms such as InferenceParamsPopover. */
  variant?: 'palette' | 'panel'
}) {
  const host = React.useRef<HTMLSpanElement>(null)
  const wasOpen = React.useRef(false)
  React.useEffect(() => {
    if (!open) {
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
            detent={detent}
            onDetentChange={(v) => setDetent(v === 'full' ? 'full' : 'half')}
          >
            {children}
          </BottomSheet>
        </>
      ) : (
        <Popover
          aria-label={title}
          className={'ac-ModelOverlay ac-ModelOverlay-' + variant}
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
