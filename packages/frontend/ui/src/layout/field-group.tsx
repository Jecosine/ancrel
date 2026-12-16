import * as React from 'react'
import type { FieldGroupProps } from './types.js'

export const FieldGroup = React.forwardRef<HTMLElement, FieldGroupProps>(
  ({ as, title, description, gap = 'gap', columns = 1, className, children, ...props }, ref) => {
    const generated = React.useId()
    const Tag = as ?? (title != null ? 'fieldset' : 'div')
    const descriptionId = description != null ? generated + '-description' : undefined
    const header = title != null
      ? (Tag === 'fieldset'
        ? <legend className="ac-FieldGroupLegend">{title}</legend>
        : <div className="ac-FieldGroupTitle">{title}</div>)
      : null
    return (
      <Tag {...props} ref={ref as never} data-ac="FieldGroup" data-gap={gap}
        aria-describedby={descriptionId}
        className={['ac-FieldGroup', className].filter(Boolean).join(' ')}>
        {header}
        {description != null && <div className="ac-FieldGroupDescription" id={descriptionId}>{description}</div>}
        <div className="ac-FieldGroupBody" data-columns={columns}>{children}</div>
      </Tag>
    )
  },
)
FieldGroup.displayName = 'FieldGroup'
