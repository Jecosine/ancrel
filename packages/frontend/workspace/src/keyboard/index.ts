import type * as React from 'react'
import type { KeyEventLike, SendShortcut } from './types.js'
export type { KeyEventLike, SendShortcut } from './types.js'

export function isImeComposing(event: KeyEventLike): boolean {
  void event
  throw new Error('isImeComposing is scheduled for M2')
}

export function guardImeEnter<E extends KeyEventLike>(handler: (event: E) => void): (event: E) => void {
  void handler
  throw new Error('guardImeEnter is scheduled for M2')
}

export function isMacPlatform(nav?: {
  platform?: string
  userAgent?: string
  userAgentData?: { platform?: string }
}): boolean {
  void nav
  throw new Error('isMacPlatform is scheduled for M2')
}

export function shouldSubmit(event: KeyEventLike, mode: SendShortcut, opts?: { isMac?: boolean }): boolean {
  void [event, mode, opts]
  throw new Error('shouldSubmit is scheduled for M2')
}

export function formatSendShortcutDisplay(mode: SendShortcut, opts?: { isMac?: boolean }): string {
  void [mode, opts]
  throw new Error('formatSendShortcutDisplay is scheduled for M2')
}

export function useImeSafeSubmit(
  mode: SendShortcut,
  onSubmit: () => void,
): {
  onKeyDown: React.KeyboardEventHandler
  onCompositionStart: React.CompositionEventHandler
  onCompositionEnd: React.CompositionEventHandler
} {
  void [mode, onSubmit]
  throw new Error('useImeSafeSubmit is scheduled for M2')
}
