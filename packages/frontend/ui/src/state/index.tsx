import * as React from 'react'
import type { EmptyStateProps, LoadingStateProps } from './types.js'

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  ({ title, description, icon, action }, ref) => (
    <div ref={ref} data-ac="EmptyState" className="ac-EmptyState">
      {icon != null && <span className="ac-EmptyStateIcon" aria-hidden="true">{icon}</span>}
      <div className="ac-EmptyStateTitle">{title}</div>
      {description != null && <div className="ac-EmptyStateDescription">{description}</div>}
      {action}
    </div>
  ),
)
EmptyState.displayName = 'EmptyState'

export const LoadingState = React.forwardRef<HTMLDivElement, LoadingStateProps>(
  ({ label, inline }, ref) => (
    <div ref={ref} className="ac-LoadingState" data-ac="LoadingState" data-inline={inline}
      role="status" aria-live="polite">
      <span className="ac-LoadingStateSpinner" aria-hidden="true" />
      {label}
    </div>
  ),
)
LoadingState.displayName = 'LoadingState'
