'use client'

import { useState } from 'react'
import { SimpleMarkdown } from '@ancrel/workspace/markdown'

const source = [
  '## Reading list', '', '- [x] Read the [overview](#overview)', '',
  '| Chapter | Note |', '| --- | --- |', '| One | Read pages 1 \\| 2 |',
].join('\n')

export default function App() {
  const [streaming, setStreaming] = useState(true)
  return <>
    <button type="button" onClick={() => setStreaming(!streaming)}>
      {streaming ? 'Finish stream' : 'Replay stream'}
    </button>
    <SimpleMarkdown source={source} streaming={streaming} className="ac-Markdown-sm" />
  </>
}
