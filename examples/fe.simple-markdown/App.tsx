'use client'

import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { SimpleMarkdown } from '@ancrel/workspace/markdown'
import '@ancrel/ui/styles.css'

// The accumulated source of a streamed reply. The trailing table has no closing blank
// line yet, so it stays readable as text until the stream finishes.
const source = [
  '## Reading list',
  '',
  '- [x] Read the [overview](#reading-list)',
  '- [ ] Skim the [changelog](https://example.com/changelog)',
  '- [ ] Ignore the [tracking pixel](javascript:alert(1))',
  '',
  '```ts',
  'const reviewed = 1 + 2',
  '```',
  '',
  '| Chapter | Note |',
  '| --- | --- |',
  '| One | Read pages 1 \\| 2 |',
].join('\n')

export default function App() {
  const [streaming, setStreaming] = useState(true)
  return <div id="reading-list">
    <Button size="sm" onClick={() => setStreaming(!streaming)}>
      {streaming ? 'Finish stream' : 'Replay stream'}
    </Button>
    <SimpleMarkdown source={source} streaming={streaming} className="ac-Markdown-sm" />
  </div>
}
