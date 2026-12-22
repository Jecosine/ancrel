'use client'

import { useState } from 'react'
import {
  Badge,
  Button,
  ChipBar,
  CollapsibleSplit,
  Inline,
  Stack,
  StatusBadge,
  type SplitPane,
  type SplitSizes,
} from '@ancrel/ui'
import { PersistedCollapsibleSplit } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

const files = [
  { id: 'a', name: 'collapsible-split/index.tsx', note: 'layout and keyboard' },
  { id: 'b', name: 'collapsible-split/styles.css', note: 'hairline separator' },
  { id: 'c', name: 'split/collapsible.tsx', note: 'commit-only persistence' },
]

const queue = [
  { id: 'q1', title: 'Collect review decisions', status: 'info' as const, label: 'Running' },
  { id: 'q2', title: 'Publish snapshot', status: 'warning' as const, label: 'Waiting' },
  { id: 'q3', title: 'Verify signature', status: 'success' as const, label: 'Done' },
]

const workbenchPanes: readonly [SplitPane, SplitPane] = [
  {
    id: 'outline',
    title: 'Outline',
    meta: '3 files',
    defaultSize: 260,
    minSize: 180,
    maxSize: 360,
    actions: <Badge variant="outline">main</Badge>,
    children: (
      <Stack gap="snug" className="ac-CollapsibleExample-pane">
        <Stack as="ul" gap="hair" className="ac-CollapsibleExample-rows">
          {files.map(file => (
            <Inline as="li" key={file.id} wrap={false} gap="snug" className="ac-CollapsibleExample-row">
              <span className="ac-CollapsibleExample-file">{file.name}</span>
              <span className="ac-CollapsibleExample-meta">{file.note}</span>
            </Inline>
          ))}
        </Stack>
        <p className="ac-CollapsibleExample-body">
          Collapse this pane from its header; the preview takes over the full width. Expand it again to restore the
          previous split.
        </p>
      </Stack>
    ),
  },
  {
    id: 'preview',
    title: 'Preview',
    meta: 'read-only',
    defaultSize: 460,
    minSize: 220,
    actions: <StatusBadge status="success" label="Ready" />,
    children: (
      <Stack gap="snug" className="ac-CollapsibleExample-pane">
        <h3 className="ac-CollapsibleExample-heading">Two panes, one axis</h3>
        <p className="ac-CollapsibleExample-body">
          Both panes keep their title bars when collapsed. While both are open, drag the hairline between them or focus
          it with Tab and use the arrow keys. Hold Shift for a larger step; Home and End jump to the bounds; Enter, 0 or
          a double click restores the default size.
        </p>
        <pre className="ac-CollapsibleExample-code" tabIndex={0}><code>{`<CollapsibleSplit
  orientation="horizontal"
  panes={[outline, preview]}
  defaultSizes={{ first: 260, second: 460 }}
/>`}</code></pre>
      </Stack>
    ),
  },
]

const sidebarPanes: readonly [SplitPane, SplitPane] = [
  {
    id: 'queue',
    title: 'Dispatch queue',
    meta: '3 items',
    defaultSize: 190,
    minSize: 140,
    maxSize: 300,
    children: (
      <Stack gap="snug" className="ac-CollapsibleExample-pane">
        <Stack as="ul" gap="hair" className="ac-CollapsibleExample-rows">
          {queue.map(item => (
            <Inline as="li" key={item.id} wrap={false} justify="between" gap="snug" className="ac-CollapsibleExample-row">
              <span className="ac-CollapsibleExample-file">{item.title}</span>
              <StatusBadge status={item.status} label={item.label} />
            </Inline>
          ))}
        </Stack>
      </Stack>
    ),
  },
  {
    id: 'notes',
    title: 'Notes',
    meta: 'draft',
    defaultSize: 200,
    minSize: 140,
    maxSize: 320,
    children: (
      <Stack gap="snug" className="ac-CollapsibleExample-pane">
        <p className="ac-CollapsibleExample-body">
          The sidebar stacks both panels vertically. Collapse either title bar and its sibling grows to fill the
          remaining height.
        </p>
        <Inline gap="tight">
          <Badge>vertical</Badge>
          <Badge variant="outline">330px</Badge>
        </Inline>
      </Stack>
    ),
  },
]

const scenarios = [
  { id: 'workbench', label: 'Workbench' },
  { id: 'sidebar', label: 'Sidebar' },
] as const
export type Scenario = (typeof scenarios)[number]['id']

export default function App({ initialScenario = 'workbench', context = '' }: { initialScenario?: Scenario; context?: string } = {}) {
  function namedPanes(panes: readonly [SplitPane, SplitPane]): readonly [SplitPane, SplitPane] {
    if (!context) return panes
    const named = (pane: SplitPane) => ({ ...pane, title: <>{pane.title}<span className="ac-CollapsibleExample-context"> · {context}</span></> })
    return [named(panes[0]), named(panes[1])]
  }
  const [scenario, setScenario] = useState<Scenario>(initialScenario)
  const [committed, setCommitted] = useState<SplitSizes | null>(null)
  return (
    <Stack gap="gap" className="ac-CollapsibleExample">
      <Inline justify="between" wrap gap="snug">
        <ChipBar aria-label="Preview mode">
          {scenarios.map(item => (
            <Button
              key={item.id}
              size="sm"
              variant="ghost"
              aria-pressed={scenario === item.id}
              onClick={() => setScenario(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </ChipBar>
        <output className="ac-CollapsibleExample-readout" aria-label="Committed sizes">
          {committed ? `Committed: ${committed.first}px · ${committed.second}px` : 'Drag the divider or use arrow keys'}
        </output>
      </Inline>
      {scenario === 'workbench' && (
        <PersistedCollapsibleSplit
          className="ac-CollapsibleExample-workbench"
          label="Editor and preview"
          orientation="horizontal"
          panes={namedPanes(workbenchPanes)}
          defaultSizes={{ first: 260, second: 460 }}
          persistKey="collapsible-split-example"
          separatorLabel="Resize editor panes"
          onSizeChange={setCommitted}
        />
      )}
      {scenario === 'sidebar' && (
        <div className="ac-CollapsibleExample-sidebar">
          <div className="ac-CollapsibleExample-sidebarHeader">
            <span className="ac-CollapsibleExample-sidebarTitle">Workspace</span>
            <Badge variant="outline">Compact</Badge>
          </div>
          <CollapsibleSplit
            className="ac-CollapsibleExample-sidebarSplit"
            label="Sidebar panels"
            orientation="vertical"
            panes={namedPanes(sidebarPanes)}
            defaultSizes={{ first: 190, second: 200 }}
            separatorLabel="Resize sidebar panels"
            onSizeChange={setCommitted}
          />
        </div>
      )}
    </Stack>
  )
}
