'use client'

import { useRef } from 'react'
import { Button } from '@ancrel/ui'
import { formatSendShortcutDisplay, useImeSafeSubmit } from '@ancrel/workspace/keyboard'
import '@ancrel/ui/styles.css'

export default function App() {
  const form = useRef<HTMLFormElement>(null)
  // The hook withholds the Enter that confirms an input-method candidate, including the
  // trailing Enter some engines deliver just after the composition ends.
  const keyboard = useImeSafeSubmit('enter', () => form.current?.requestSubmit())
  return (
    <form ref={form} onSubmit={event => {
      event.preventDefault()
      const result = event.currentTarget.elements.namedItem('sent') as HTMLOutputElement
      result.value = String(new FormData(event.currentTarget).get('message'))
    }}>
      <label>
        Message
        <textarea name="message" {...keyboard} />
      </label>
      <Button type="submit">Send {formatSendShortcutDisplay('enter')}</Button>
      <output name="sent" aria-label="Last sent message" />
    </form>
  )
}
