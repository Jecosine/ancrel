import * as React from 'react'
import { Anchor, type TriggerProps } from '../overlay/anchor.js'
import { FocusScope, LayerStack, useDismiss } from '../overlay/index.js'
import type { PopoverProps } from './types.js'

const Content = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & {
  anchorRef: React.RefObject<HTMLSpanElement | null>
  dismiss(): void
}>(function Content({ children, anchorRef, dismiss, ...props }, ref) {
  const panel = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => panel.current!, [])
  useDismiss({ open: true, layerRef: panel, triggerRef: anchorRef, onDismiss: dismiss })
  return <div {...props} ref={panel} role="dialog" data-ac="Popover">
    <FocusScope trapped={false}>{children}</FocusScope>
  </div>
})

export const Popover = React.forwardRef<HTMLDivElement, PopoverProps>(function Popover(
  { trigger, open, defaultOpen = false, onOpenChange, placement = 'bottom', children, className, 'aria-label': label }, ref,
) {
  const [local, setLocal] = React.useState(defaultOpen)
  const expanded = open ?? local
  const change = (next: boolean) => {
    if (open === undefined) setLocal(next)
    onOpenChange?.(next)
  }
  const anchor = React.useRef<HTMLSpanElement>(null)
  const id = React.useId()
  const element = trigger as React.ReactElement<TriggerProps>
  const triggerId = element.props.id ?? id + '-trigger'
  const button = React.cloneElement(element, {
    id: triggerId, 'aria-haspopup': 'dialog', 'aria-controls': expanded ? id : undefined, 'aria-expanded': expanded,
    onClick(event) {
      element.props.onClick?.(event)
      if (!event.defaultPrevented) change(!expanded)
    },
  })
  return <LayerStack><Anchor open={expanded} anchorRef={anchor} trigger={button} panel={style =>
    <Content ref={ref} anchorRef={anchor} dismiss={() => change(false)} id={id} aria-label={label}
      aria-labelledby={label ? undefined : triggerId} data-placement={placement} style={style}
      className={['ac-Floating', 'ac-Popover', className].filter(Boolean).join(' ')}>{children}</Content>
  } /></LayerStack>
})
