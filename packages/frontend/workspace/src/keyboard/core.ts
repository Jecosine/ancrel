import type { KeyEventLike, SendShortcut } from './types.js'

export function isImeComposing(event: KeyEventLike): boolean {
  const native = event.nativeEvent
  return Boolean(
    event.isComposing || native?.isComposing ||
    event.keyCode === 229 || native?.keyCode === 229 || event.which === 229 ||
    event.key === 'Process' || (native && 'key' in native && native.key === 'Process'),
  )
}

export function guardImeEnter<E extends KeyEventLike>(handler: (event: E) => void): (event: E) => void {
  return event => {
    if (event.key !== 'Enter' || !isImeComposing(event)) handler(event)
  }
}

export function isMacPlatform(nav?: {
  platform?: string
  userAgent?: string
  userAgentData?: { platform?: string }
}): boolean {
  const device: typeof nav = nav ?? globalThis.navigator
  return /mac|iphone|ipad|ipod/i.test(device?.userAgentData?.platform || device?.platform || device?.userAgent || '')
}

export function shouldSubmit(event: KeyEventLike, mode: SendShortcut, opts?: { isMac?: boolean }): boolean {
  if (event.key !== 'Enter' || isImeComposing(event) || event.shiftKey || event.altKey) return false
  if (mode === 'enter') return !event.metaKey && !event.ctrlKey
  return Boolean((opts?.isMac ?? isMacPlatform()) ? event.metaKey : event.ctrlKey)
}

export function formatSendShortcutDisplay(mode: SendShortcut, opts?: { isMac?: boolean }): string {
  if (mode === 'enter') return '↵'
  return (opts?.isMac ?? isMacPlatform()) ? '⌘↵' : 'Ctrl+Enter'
}
