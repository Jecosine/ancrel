import type { ReactNode } from 'react'
import type { Tone } from '../badge/types.js'

export interface ToastOptions {
  message: ReactNode
  tone?: Tone
  durationMs?: number
}

/** Each enqueue receives a distinct ID, even for identical messages. */
export interface ToastItem extends ToastOptions {
  readonly id: string
}

export interface ToastController {
  readonly items: readonly ToastItem[]
  push(options: ToastOptions): string
  dismiss(id: string): void
}

export interface ToastProviderProps {
  children: ReactNode
  durationMs?: number
}

export interface ToastViewportProps {
  'aria-label'?: string
  className?: string
}
