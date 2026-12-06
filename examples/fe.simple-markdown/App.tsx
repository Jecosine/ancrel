'use client'

import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { SimpleMarkdown } from '@ancrel/workspace/markdown'
import '@ancrel/ui/styles.css'

const source = [
  '## Reading list', '', '- [x] Read the [overview](#overview)', '',
  '| Chapter | Note |', '| --- | --- |', '| One | Read pages 1 \\| 2 |',
].join('\n')

export default function App() {
  const [streaming, setStreaming] = useState(true)
  return <>
    <Button size="sm" onClick={() => setStreaming(!streaming)}>
      {streaming ? 'Finish stream' : 'Replay stream'}
    </Button>
    <SimpleMarkdown source={source} streaming={streaming} className="ac-Markdown-sm" />
  </>
}
