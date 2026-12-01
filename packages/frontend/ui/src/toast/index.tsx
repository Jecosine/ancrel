import * as React from 'react'
import type { ToastViewportProps, ToastController, ToastProviderProps, ToastItem as ToastRecord } from './types.js'

export const ToastViewport = React.forwardRef<HTMLDivElement, ToastViewportProps>(function ToastViewport(_props, _ref) {
  return null
})

export function ToastProvider({ children }: ToastProviderProps): React.ReactElement {
  return <>{children}</>
}

export function useToast(): ToastController {
  throw new Error('Toast delivery is pending implementation')
}

export type ToastItem = ToastRecord

export function ToastItem(props: ToastItem): React.ReactElement | null
export function ToastItem() {
  return null
}
