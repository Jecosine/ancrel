'use client'

import { formatSendShortcutDisplay, shouldSubmit } from '@ancrel/workspace/keyboard'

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
      <button type="submit">Send {formatSendShortcutDisplay('enter')}</button>
      <output name="sent" aria-label="Last sent message" />
    </form>
  )
}
