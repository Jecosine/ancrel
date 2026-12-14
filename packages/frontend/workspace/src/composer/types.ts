import type { ReactNode } from 'react'
import type { SendShortcut } from '../keyboard/types.js'

export interface ChatComposerProps {
  value: string
  onValueChange(value: string): void
  onSend(value: string): void
  onInterrupt?(): void
  busy?: boolean
  disabled?: boolean
  compact?: boolean
  shortcut?: SendShortcut
  placeholder?: string
  label: string
  sendLabel?: string
  interruptLabel?: string
  leading?: ReactNode
  trailing?: ReactNode
  className?: string
}

export interface ResponsiveChatComposerProps extends ChatComposerProps {
  modelSelector?: ReactNode
  aboveComposer?: ReactNode
}
