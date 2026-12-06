'use client'

import { Button } from '@ancrel/ui'
import { formatSendShortcutDisplay, shouldSubmit } from '@ancrel/workspace/keyboard'
import '@ancrel/ui/styles.css'

export default function App() {
  return (
    <form onSubmit={event => {
      event.preventDefault()
      const form = event.currentTarget
      const result = form.elements.namedItem('sent') as HTMLOutputElement
      result.value = String(new FormData(form).get('message'))
    }}>
      <label>
        Message
        <textarea name="message" onKeyDown={event => {
          if (shouldSubmit(event, 'enter')) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }} />
      </label>
      <Button type="submit">Send {formatSendShortcutDisplay('enter')}</Button>
      <output name="sent" aria-label="Last sent message" />
    </form>
  )
}
