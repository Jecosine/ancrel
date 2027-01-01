import { ChevronRight } from '@ancrel/icons'
import { useControllableState } from '../internal/index.js'
import * as React from 'react'
import type { DisclosureProps } from './types.js'

export const Disclosure = React.forwardRef<HTMLDetailsElement, DisclosureProps>(function Disclosure(
  { summary, open, defaultOpen = false, onOpenChange, children, className }, ref,
) {
  const id = React.useId()
  const [isOpen, change] = useControllableState('Disclosure', open, defaultOpen, onOpenChange)

  return <div data-ac="Disclosure" className={className ? `ac-Disclosure ${className}` : 'ac-Disclosure'}>
    <button className="ac-DisclosureTrigger" type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => change(!isOpen)}>
      <ChevronRight className="ac-DisclosureChevron" />
      {summary}
    </button>
    <details id={id} ref={ref} open={isOpen} className="ac-DisclosurePanel">
      <summary hidden />
      <div className="ac-DisclosureClip"><div className="ac-DisclosureBody">{children}</div></div>
    </details>
  </div>
})
