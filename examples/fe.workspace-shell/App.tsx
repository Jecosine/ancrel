'use client'

import type { ReactNode } from 'react'
import { Badge, Button, StatusBadge } from '@ancrel/ui'
import { ActivityRail, WorkspaceShell, type ActivityRailItem } from '@ancrel/workspace'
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

const files = ['rail.tsx', 'rail.css', 'rail.test.tsx']

const diff = [
  ' .ac-ActivityRail-item[aria-current="page"] {',
  '   color: var(--ac-sys-ink-primary);',
  '-  background: var(--ac-sys-surface-raised);',
  '+  background: var(--ac-sys-action-selected);',
  '+  box-shadow: inset 1.5px 0 0 var(--ac-sys-action-accent);',
  ' }',
]

export default function App() {
  return <section aria-label="Review workspace" className="ac-WorkspaceExample">
    <WorkspaceShell mainAs="div" narrowBreakpoint={640}
      titleBar={<div className="ac-WorkspaceExample-title">
        <span className="ac-WorkspaceExample-name">atlas-api</span>
        <Badge variant="outline">main</Badge>
        <StatusBadge status="success" label="Deployed" />
      </div>}
      rail={<ActivityRail aria-label="Project sections" items={railItems} selectedId="deployments" />}
      sidebar={<nav aria-label="Changed files" className="ac-WorkspaceExample-pane">
        <h3>Changed files</h3>
        <div className="ac-WorkspaceExample-files">
          {files.map(file => <Button key={file} variant="ghost" size="sm">{file}</Button>)}
        </div>
      </nav>}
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
        <p>The selected destination now keeps its accent indicator while it has keyboard focus; the ring is added, never swapped.</p>
        <pre className="ac-WorkspaceExample-diff" tabIndex={0}><code>{diff.join('\n')}</code></pre>
      </div>
    </WorkspaceShell>
  </section>
}
