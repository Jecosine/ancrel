import * as React from 'react'
import { FieldContext } from './context.js'
import type { FieldProps } from './types.js'

function hasContent(value: React.ReactNode) {
  return value != null && typeof value !== 'boolean' && value !== ''
}

export const Field = React.forwardRef<HTMLDivElement, FieldProps>(
  ({ label, description, error, required, action, children }, ref) => {
    const generated = React.useId()
    const childId = React.isValidElement<{ id?: string }>(children) && typeof children.type !== 'string'
      ? children.props.id : undefined
    const id = childId || generated
    const descriptionId = hasContent(description) ? generated + '-description' : undefined
    const errorId = hasContent(error) ? generated + '-error' : undefined
    const describedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined

    return (
      <div className="ac-Field" data-ac="Field" ref={ref}>
        <div className="ac-FieldHeader">
          <label className="ac-FieldLabel" htmlFor={id}>
            {label}{required && <span className="ac-FieldRequired" aria-hidden="true"> *</span>}
          </label>
          {action != null && <span className="ac-FieldAction">{action}</span>}
        </div>
        <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(errorId), required }}>
          {children}
        </FieldContext.Provider>
        {descriptionId && <div className="ac-FieldDescription" id={descriptionId}>{description}</div>}
        {errorId && <div className="ac-FieldError" id={errorId} role="alert">{error}</div>}
      </div>
    )
  },
)
Field.displayName = 'Field'
