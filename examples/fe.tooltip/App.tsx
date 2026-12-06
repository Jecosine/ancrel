'use client'

import { Button, IconButton, Tooltip } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8" />
      <path d="M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8" />
    </svg>
  )
}

export default function App() {
  return (
    <div>
      <Tooltip content="Keyboard shortcut: Ctrl + P" placement="bottom">
        <Button>Print</Button>
      </Tooltip>
      <Tooltip content="Copy a link to this page" placement="bottom">
        <IconButton aria-label="Copy link" icon={<LinkIcon />} />
      </Tooltip>
      <Tooltip content="Opens the release notes without the hover delay" delayMs={0} placement="top">
        <Button variant="ghost">Release notes</Button>
      </Tooltip>
    </div>
  )
}
