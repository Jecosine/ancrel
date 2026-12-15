'use client'

import { useState } from 'react'
import { Button, EmptyState, LoadingState } from '@ancrel/ui'
import { SimpleMarkdown } from '@ancrel/workspace/markdown'
import { Transcript, type TranscriptMessage } from '@ancrel/workspace/transcript'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

const reply = 'The failing step is `pnpm test`. `computeEffectiveWidths` reads `container.width` before the observer reports one.\n\n- Keep the configured widths for the **first frame**.\n- Add a test for a container that has not been measured yet.'
const partial = 'The failing step is `pnpm test`. `computeEffectiveWidths` reads `container.width` before the'

export default function App() {
  const [streamState, setStreamState] = useState<'empty' | 'streaming' | 'done'>('empty')
  const messages: TranscriptMessage[] = [
    { id: 'question', role: 'You', content: 'Why did build #1282 fail on fix/split-handle?' },
    { id: 'log', role: 'tool', content: 'read build-1282.log · 412 lines\nmatch: "TypeError: Cannot read properties of undefined (reading \'width\')" at src/split/widths.ts:48' },
    { id: 'trace', role: 'trace', content: 'Compared widths.ts on fix/split-handle with main: 1 file changed, 6 insertions, 2 deletions.' },
    { id: 'reply', role: 'Assistant', content: streamState === 'done' ? reply : partial },
  ]
  return <div className="ac-TranscriptExample">
    <Button disabled={streamState === 'done'} onClick={() => setStreamState(streamState === 'empty' ? 'streaming' : 'done')}>
      {streamState === 'empty' ? 'Start review' : 'Finish review'}
    </Button>
    {streamState === 'empty' ? <EmptyState title="Start a review to see the conversation" description="The assistant reads the build log and the changed files before it answers." /> :
      <Transcript className="ac-TranscriptExample-content" label="Review conversation" messages={messages} renderMessage={message =>
        typeof message.content === 'string'
          ? <SimpleMarkdown source={message.content} streaming={streamState === 'streaming' && message.id === 'reply'} />
          : message.content} />}
    {streamState === 'streaming' && <LoadingState label="Receiving reply" inline />}
  </div>
}
