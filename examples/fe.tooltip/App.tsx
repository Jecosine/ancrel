'use client'

import { Button, Tooltip } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return <Tooltip content="Keyboard shortcut: Ctrl + P" placement="bottom">
    <Button>Print</Button>
  </Tooltip>
}
