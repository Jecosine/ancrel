import * as React from 'react'
import type { EmptyStateProps, LoadingStateProps } from './types.js'

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(() => null)
EmptyState.displayName = 'EmptyState'

export const LoadingState = React.forwardRef<HTMLDivElement, LoadingStateProps>(() => null)
LoadingState.displayName = 'LoadingState'
