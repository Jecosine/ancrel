import * as React from 'react'
import type { DisclosureProps } from './types.js'

export const Disclosure = React.forwardRef<HTMLDetailsElement, DisclosureProps>(function Disclosure(
  { summary, open, defaultOpen = false, onOpenChange, children, className }, ref,
) {
  const id = React.useId()
  const [expanded, setExpanded] = React.useState(defaultOpen)
  const isOpen = open ?? expanded
  function toggle() {
    if (open === undefined) setExpanded(!isOpen)
    onOpenChange?.(!isOpen)
  }

  return <div data-ac="Disclosure" className={className ? `ac-Disclosure ${className}` : 'ac-Disclosure'}>
    <button className="ac-DisclosureTrigger" type="button" aria-expanded={isOpen} aria-controls={id} onClick={toggle}>
      <svg className="ac-DisclosureChevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="m6 4 4 4-4 4" />
      </svg>
      {summary}
    </button>
    <details id={id} ref={ref} open={isOpen} className="ac-DisclosurePanel">
      <summary hidden />
      <div className="ac-DisclosureClip"><div className="ac-DisclosureBody">{children}</div></div>
    </details>
  </div>
})
