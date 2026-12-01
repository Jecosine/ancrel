'use client'

import { ResizableSplit } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'

export default function App() {
  return (
    <ResizableSplit
      left={<nav aria-label="Contents">Contents</nav>}
      leftConfig={{ defaultWidth: 240, minWidth: 180, maxWidth: 360 }}
      right={<aside aria-label="Notes">Notes</aside>}
      rightConfig={{ defaultWidth: 280, minWidth: 200, maxWidth: 480 }}
      labels={{ leftHandle: 'Resize contents', rightHandle: 'Resize notes' }}
      persistKey="reading-room"
    >
      <article><h2>Reading room</h2><p>Use either separator to make more room for the text.</p></article>
    </ResizableSplit>
  )
}
