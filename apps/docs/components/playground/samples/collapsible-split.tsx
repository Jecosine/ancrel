import { CollapsibleSplit, type SplitPane, type SplitOrientation } from '@ancrel/ui'

const panes: readonly [SplitPane, SplitPane] = [
  {
    id: 'first',
    title: 'Outline',
    meta: '3 files',
    defaultSize: 180,
    minSize: 100,
    maxSize: 280,
    children: <p>Files and sections sit in the first pane.</p>,
  },
  {
    id: 'second',
    title: 'Preview',
    meta: 'read-only',
    defaultSize: 220,
    minSize: 100,
    children: <p>Collapse either title bar to hand the remaining space to its sibling.</p>,
  },
]

export function Sample({ orientation }: { orientation: SplitOrientation }) {
  return (
    <CollapsibleSplit
      label="Sample panels"
      orientation={orientation}
      panes={panes}
      defaultSizes={{ first: 180, second: 220 }}
      separatorLabel="Resize sample panes"
    />
  )
}
