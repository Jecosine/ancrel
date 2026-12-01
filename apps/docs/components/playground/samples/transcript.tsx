import { Transcript } from '@ancrel/workspace/transcript'

export function Sample({ reply }: { reply: string }) {
  return <Transcript label="Build conversation" messages={[
    { id: 'question', role: 'Reader', content: 'What changed?' },
    { id: 'reply', role: 'Editor', content: reply },
  ]} />
}
