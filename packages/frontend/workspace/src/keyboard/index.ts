import type * as React from 'react'
import { useRef } from 'react'
import { isImeComposing, shouldSubmit } from './core.js'
import type { SendShortcut } from './types.js'

export type { KeyEventLike, SendShortcut } from './types.js'
export * from './core.js'

export function useImeSafeSubmit(
  mode: SendShortcut,
  onSubmit: () => void,
): {
  onKeyDown: React.KeyboardEventHandler
  onCompositionStart: React.CompositionEventHandler
  onCompositionEnd: React.CompositionEventHandler
} {
  const composing = useRef(false)
  const sawCandidateEnter = useRef(false)
  const endedAt = useRef(-Infinity)
  return {
    onCompositionStart() {
      composing.current = true
      sawCandidateEnter.current = false
      endedAt.current = -Infinity
    },
    onCompositionEnd() {
      composing.current = false
      endedAt.current = sawCandidateEnter.current ? -Infinity : Date.now()
    },
    onKeyDown(event) {
      if (event.key !== 'Enter') return
      // WebKit may deliver the candidate-confirming Enter just after compositionend.
      const trailingEnter = Date.now() - endedAt.current < 30
      endedAt.current = -Infinity
      if (composing.current || isImeComposing(event)) {
        sawCandidateEnter.current = true
        return
      }
      if (!trailingEnter && shouldSubmit(event, mode)) {
        event.preventDefault()
        onSubmit()
      }
    },
  }
}
