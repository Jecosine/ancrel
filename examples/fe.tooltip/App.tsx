'use client'

import { Link2 } from '@ancrel/icons'
import { Button, IconButton, Tooltip } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

function LinkIcon() {
  return <Link2 size={16} />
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
