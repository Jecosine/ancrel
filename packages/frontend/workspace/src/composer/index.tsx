import * as React from 'react'
import { Button } from '@ancrel/ui'
import { formatSendShortcutDisplay, isImeComposing, isMacPlatform, useImeSafeSubmit } from '../keyboard/index.js'
import type { ResponsiveChatComposerProps, ChatComposerProps } from './types.js'

export type * from './types.js'

export const ChatComposer:
  React.ForwardRefExoticComponent<ResponsiveChatComposerProps & React.RefAttributes<HTMLTextAreaElement>> &
  React.ForwardRefExoticComponent<ChatComposerProps & React.RefAttributes<HTMLTextAreaElement>> =
  React.forwardRef<HTMLTextAreaElement, ResponsiveChatComposerProps>(function ChatComposer(
  { value, onValueChange, onSend, onInterrupt, busy = false, disabled = false, compact = false,
    shortcut = 'enter', placeholder, label, sendLabel = 'Send', interruptLabel = 'Stop',
    leading, trailing, modelSelector, aboveComposer, className },
  ref,
) {
  const canSend = !disabled && !busy && value.trim().length > 0
  const interrupt = busy && !disabled ? onInterrupt : undefined
  const submit = () => { if (canSend) onSend(value) }
  const keyboard = useImeSafeSubmit(shortcut, submit)
  const composing = React.useRef(false)
  const [isMac, setIsMac] = React.useState(false)
  React.useEffect(() => setIsMac(isMacPlatform()), [])

  const composer = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const viewport = window.visualViewport
    const node = composer.current
    if (!viewport || !node) return
    const update = () => {
      // Measure actual overlap, including any offset already applied by a host.
      const bottom = node.getBoundingClientRect().bottom
      const overlap = Math.max(0, Math.min(window.innerHeight, bottom) - viewport.height - viewport.offsetTop)
      node.style.setProperty('--ac-private-composer-offset', overlap + 'px')
      node.toggleAttribute('data-occluded', overlap > 0)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  function handleEscape(event: React.KeyboardEvent<HTMLDivElement>) {
    const root = event.currentTarget
    const focusRoot = root.getRootNode() as Document | ShadowRoot
    if (event.key !== 'Escape' || event.defaultPrevented || !interrupt || composing.current ||
        isImeComposing(event) || !root.contains(focusRoot.activeElement) ||
        !root.contains(event.target as Node)) return
    event.preventDefault()
    event.stopPropagation()
    interrupt()
  }

  return (
    <div ref={composer} className={className ? `ac-ChatComposer ${className}` : 'ac-ChatComposer'}
      data-ac="ChatComposer" data-compact={compact || undefined} onKeyDown={handleEscape}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false }}
      onBlur={() => { composing.current = false }}>
      {aboveComposer != null && <div className="ac-ChatComposer-above">{aboveComposer}</div>}
      <textarea ref={ref} className="ac-ChatComposer-input" rows={compact ? 1 : 2}
        aria-label={label} placeholder={placeholder} disabled={disabled} value={value}
        onChange={event => onValueChange(event.currentTarget.value)} {...keyboard} />
      <div className="ac-ChatComposer-footer">
        {leading}
        {modelSelector}
        <span className="ac-ChatComposer-shortcut">
          {busy && onInterrupt ? 'Esc' : formatSendShortcutDisplay(shortcut, { isMac })}
        </span>
        {trailing}
        {busy && onInterrupt
          ? <Button variant="danger" size={compact ? 'sm' : 'md'} disabled={disabled}
              onClick={() => onInterrupt()}>{interruptLabel}</Button>
          : <Button variant="primary" size={compact ? 'sm' : 'md'} disabled={!canSend}
              onClick={submit}>{sendLabel}</Button>}
      </div>
    </div>
  )
})
