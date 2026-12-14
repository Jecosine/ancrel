'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Badge, Field, StatusBadge, TextInput } from '@ancrel/ui'
import { ActivityRail, NavTree, WorkspaceShell, type ActivityRailItem, type NavTreeNode } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

function icon(paths: ReactNode) {
  return <svg className="ac-WorkspaceExample-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths}</svg>
}

const railItems: ActivityRailItem[] = [
  { id: 'overview', label: 'Overview', icon: icon(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>) },
  { id: 'deployments', label: 'Deploys', icon: icon(<><path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></>), badge: 12 },
  { id: 'environments', label: 'Envs', icon: icon(<><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>) },
  { id: 'logs', label: 'Logs', icon: icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m7 9 3 3-3 3" /><path d="M12 15h5" /></>) },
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
