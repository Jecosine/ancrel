'use client'

import { useState } from 'react'
import { Archive, Link2, PinFilled } from '@ancrel/icons'
import { IconButton } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const glyph = {
  pin: <PinFilled />,
  link: <Link2 />,
  archive: <Archive />,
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
