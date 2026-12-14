import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { ActivityRail, ChatComposer, WorkspaceShell, type NarrowLayout, type ShellPane } from '@ancrel/workspace'

export function Sample({ inspector, narrowLayout }: { inspector: boolean; narrowLayout: NarrowLayout }) {
  const [pane, setPane] = useState<ShellPane>('main')
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState('')
  const [section, setSection] = useState('Build')
  return <WorkspaceShell mainAs="div" narrowLayout={narrowLayout} narrowPane={pane} onNarrowPaneChange={setPane}
    labels={{ showSidebar: 'Browse', showInspector: 'Review', backToMain: 'Return' }}
    rail={<ActivityRail aria-label="Report sections" selectedId={section} onSelect={setSection}
      items={['Build', 'Tests'].map(label => ({ id: label, label, icon: label[0] }))} />}
    sidebar="Release notes" inlineProperties="core-gateway · #4821" companionBar="Revision 2"
    inspector={inspector ? 'Revision 2 · 24 checks passed' : undefined}
    statusBar={narrowLayout === 'studio' && <ChatComposer compact label="Review note" value={draft}
      onValueChange={setDraft} onSend={value => { setSent(value); setDraft('') }}
      aboveComposer={inspector && <Button onClick={() => setPane('inspector')}>Review changes</Button>} />}>
    <p>{section} summary</p>{sent && <p>{sent}</p>}
  </WorkspaceShell>
}
