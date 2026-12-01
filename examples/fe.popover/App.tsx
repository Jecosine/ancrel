'use client'

import { Button, Popover } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return <Popover placement="bottom" trigger={<Button>Display options</Button>}>
    <label><input type="checkbox" /> Show page numbers</label>
  </Popover>
}
