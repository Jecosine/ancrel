import * as React from 'react'
import { Divider } from './divider.js'
import type { ActionBarProps } from './types.js'

export const ActionBar = React.forwardRef<HTMLElement, ActionBarProps>(
  ({ as: Tag = 'div', justify = 'end', wrap = true, gap = 'snug', padding = 'none', divider = false,
    className, children, ...props }, ref) => {
    const content = (
      <Tag {...props} ref={ref as never} data-ac="ActionBar" data-justify={justify} data-wrap={wrap}
        data-gap={gap} data-padding={padding} className={['ac-ActionBar', className].filter(Boolean).join(' ')}>
        {children}
      </Tag>
    )
    if (!divider) return content
    return (
      <div className="ac-ActionBarGroup" data-ac="ActionBarGroup">
        <Divider />
        {content}
      </div>
    )
  },
)
ActionBar.displayName = 'ActionBar'
