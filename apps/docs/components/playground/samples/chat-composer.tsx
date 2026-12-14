import { useState } from 'react'
import { BottomSheet, Button, ChipBar, Select } from '@ancrel/ui'
import { ChatComposer, type ChatComposerProps } from '@ancrel/workspace'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'

export function Sample({ compact }: Pick<ChatComposerProps, 'compact'>) {
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState('')
  const [review, setReview] = useState(false)
  const [approved, setApproved] = useState(false)
  const [model, setModel] = useState('Reasoning')
  return <>
    <ChatComposer compact={compact} label="Build note" value={draft} onValueChange={setDraft}
      placeholder="Ask about build #4821"
      modelSelector={<Select size="sm" aria-label="Model" value={model} onChange={event => setModel(event.target.value)}
        className="ac-review-model">
        <option>Reasoning</option><option>Fast</option>
      </Select>}
      aboveComposer={<ChipBar aria-label="Build approval">
        <Button size="sm" aria-haspopup="dialog" onClick={() => setReview(true)}>Review #4821</Button>
        <Button size="sm" variant="ghost" aria-haspopup="dialog" disabled={approved} onClick={() => setReview(true)}>
          {approved ? 'Approved' : 'Approve change'}
        </Button>
      </ChipBar>}
      onSend={value => { setSent(model + ' · ' + value); setDraft('') }} />
    <BottomSheet title="Review #4821" open={review} onOpenChange={setReview}
      footer={<Button disabled={approved} onClick={() => { setApproved(true); setReview(false) }}>Approve change</Button>}>
      <UnifiedDiffBlock narrowMode="files" diff={'--- a/config.ts\n+++ b/config.ts\n@@ -1 +1 @@\n-trace: true\n+trace: false'} />
    </BottomSheet>
    {sent && <output>{sent}</output>}
  </>
}
