import * as React from 'react'
import type { FocusScopeProps, DismissOptions, LayerStackProps, PortalProps } from './types.js'

export const FocusScope = React.forwardRef<HTMLDivElement, FocusScopeProps>(function FocusScope(_props, _ref) {
  return null
})

export function Portal(props: PortalProps): React.ReactElement | null
export function Portal() {
  return null
}

export function LayerStack({ children }: LayerStackProps): React.ReactElement {
  return <>{children}</>
}

export function useDismiss(options: DismissOptions): void
export function useDismiss() {}
