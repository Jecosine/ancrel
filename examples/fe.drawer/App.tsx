'use client'

import { useState } from 'react'
import { Button, Drawer } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [side, setSide] = useState<'left' | 'right' | null>(null)
  return <>
    <Button onClick={() => setSide('left')}>Inspect from left</Button>
    <Button onClick={() => setSide('right')}>Inspect from right</Button>
    <Drawer open={side !== null} side={side ?? 'right'} onOpenChange={() => setSide(null)}
      title="Page details" description="Current page metadata">
      <p>Language: English</p>
    </Drawer>
  </>
}
