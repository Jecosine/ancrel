'use client'

import { useState } from 'react'
import { IconButton } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const glyph = {
  pin: (
    <svg viewBox="0 0 16 16" fill="currentColor" focusable="false">
      <path d="m5 2 6 0-1 4 2 3v1H8.7L8 15l-.7-5H4V9l2-3Z" />
    </svg>
  ),
  link: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" focusable="false">
      <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8" />
      <path d="M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8" />
    </svg>
  ),
  archive: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" focusable="false">
      <path d="M2.5 4.5h11v2h-11z" />
      <path d="M3.5 6.5v6h9v-6" />
      <path d="M6.5 9h3" />
    </svg>
  ),
}

export default function App() {
  const [pinned, setPinned] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <section aria-label="Note actions">
      <p>Release notes</p>
      <div role="group" aria-label="Note toolbar">
        <IconButton aria-label="Pin note" pressed={pinned} onClick={() => setPinned(value => !value)}
          icon={glyph.pin} />
        <IconButton aria-label="Copy link" variant="secondary" size="sm" onClick={() => setCopied(true)}
          icon={glyph.link} />
        <IconButton aria-label="Archive note" variant="secondary" size="sm" disabled
          icon={glyph.archive} />
      </div>
      <p>
        <span>{pinned ? 'Pinned' : 'Unpinned'}</span>
        {' · '}
        <span role="status">{copied ? 'Link copied' : ''}</span>
      </p>
    </section>
  )
}
