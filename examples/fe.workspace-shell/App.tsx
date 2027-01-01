'use client'

import { useEffect, useRef, useState } from 'react'
import { Code, Layers, LayoutGrid, Upload } from '@ancrel/icons'
import { Badge, Field, StatusBadge, TextInput } from '@ancrel/ui'
import { ActivityRail, NavTree, WorkspaceShell, type ActivityRailItem, type NavTreeNode } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

const railItems: ActivityRailItem[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid className="ac-WorkspaceExample-icon" /> },
  { id: 'deployments', label: 'Deploys', icon: <Upload className="ac-WorkspaceExample-icon" />, badge: 12 },
  { id: 'environments', label: 'Envs', icon: <Layers className="ac-WorkspaceExample-icon" /> },
  { id: 'logs', label: 'Logs', icon: <Code className="ac-WorkspaceExample-icon" /> },
]

const fileNodes: NavTreeNode[] = [
  { id: 'rail.tsx', label: 'rail.tsx' },
  { id: 'rail.css', label: 'rail.css' },
  { id: 'rail.test.tsx', label: 'rail.test.tsx' },
]

const diff = [
  ' .ac-ActivityRail-item[aria-current="page"] {',
  '   color: var(--ac-sys-ink-primary);',
  '-  background: var(--ac-sys-surface-raised);',
  '+  background: color-mix(in srgb,',
  '+    var(--ac-sys-action-accent) 11%, transparent);',
  ' }',
  '+.ac-ActivityRail-item[aria-current="page"]::before {',
  '+  inline-size: var(--ac-sys-space-hair);',
  '+  block-size: var(--ac-sys-size-icon);',
  '+  background: var(--ac-sys-action-accent);',
  '+}',
]

function FileList({ selected, select }: { selected: string; select(id: string): void }) {
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    if (list.current?.closest('[role="dialog"]')) {
      list.current.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
    }
  }, [])
  return <NavTree ref={list} aria-label="Changed files" heading="Changed files" className="ac-WorkspaceExample-tree"
    nodes={fileNodes} activeId={selected} onSelect={select} />
}

export default function App({ embedded = false }: { embedded?: boolean } = {}) {
  const [selectedFile, setSelectedFile] = useState('rail.css')
  return <section aria-label="Review workspace" className="ac-WorkspaceExample">
    <WorkspaceShell mainAs={embedded ? 'div' : 'main'} preset="workbench" narrowBreakpoint={640} labels={{ backToMain: 'Return to review' }}
      titleBar={<div className="ac-WorkspaceExample-title">
        <span className="ac-WorkspaceExample-name">atlas-api</span>
        <Badge variant="outline">main</Badge>
        <StatusBadge status="success" label="Deployed" />
      </div>}
      rail={<ActivityRail aria-label="Project sections" items={railItems} selectedId="deployments" />}
      sidebar={<FileList selected={selectedFile} select={setSelectedFile} />}
      inspector={<div className="ac-WorkspaceExample-pane">
        <h3>Deployment</h3>
        <dl className="ac-WorkspaceExample-facts">
          <dt>Build</dt><dd>#1284</dd>
          <dt>Commit</dt><dd>9f3c1ab</dd>
          <dt>Region</dt><dd>eu-central-1</dd>
          <dt>Duration</dt><dd>2m 14s</dd>
        </dl>
      </div>}
      statusBar={<div className="ac-WorkspaceExample-status">
        <span>Build #1284 · 2m 14s</span>
        <span>eu-central-1</span>
      </div>}
      split={{
        leftConfig: { defaultWidth: 220, minWidth: 180, maxWidth: 320 },
        rightConfig: { defaultWidth: 240, minWidth: 200, maxWidth: 360 },
        labels: { leftHandle: 'Resize file list', rightHandle: 'Resize deployment details' },
      }}>
      <div className="ac-WorkspaceExample-pane">
        <h3>Focus ring for the selected rail item</h3>
        <p>The selected destination pairs a borderless soft capsule with a straight outer-edge indicator bar, keeping both visible under keyboard focus.</p>
        <Field label="Review draft"><TextInput placeholder="Leave a review note" /></Field>
        <pre className="ac-WorkspaceExample-diff" tabIndex={0}><code>{diff.join('\n')}</code></pre>
      </div>
    </WorkspaceShell>
  </section>
}
