'use client'

import { useState } from 'react'
import { Button, ChipBar, Inline, Stack, StatusBadge } from '@ancrel/ui'
import {
  ExecutionTracePanel,
  WorkDispatchTree,
  type WorkGroup,
  type WorkTraceNode,
} from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import './example.css'

const base = Date.now() - 14_000

const groups: readonly WorkGroup[] = [
  {
    id: 'dispatch',
    label: 'Dispatch',
    kind: 'session',
    summary: { running: 1, waitingConfirm: 1, total: 4 },
    nodes: [
      {
        id: 'task-plan',
        kind: 'task',
        title: 'Plan release notes',
        status: 'running',
        liveStep: {
          id: 'plan-step',
          status: 'running',
          label: 'Reading changed files in packages/ui',
          startedAt: base + 12_000,
        },
        startedAt: base,
        endedAt: base + 13_000,
        durationMs: 13_000,
        result: 'Draft outline ready',
        children: [
          {
            id: 'tool-search',
            kind: 'tool',
            title: 'Search changed files',
            status: 'done',
            tool: 'search',
            params: { query: 'split', scope: 'packages/ui' },
            target: [
              { id: 'host', label: 'Host', value: 'local-01' },
              { id: 'workspace', label: 'Workspace', value: 'ancrel' },
            ],
            stages: [
              { id: 'yield', label: 'Primary pass', status: 'done', durationMs: 420 },
              { id: 'trail', label: 'Trailing check', status: 'done', durationMs: 180 },
            ],
            startedAt: base + 1000,
            endedAt: base + 2600,
            durationMs: 1600,
            result: '6 files changed',
            children: [
              {
                id: 'tool-read',
                kind: 'tool',
                title: 'Read split sources',
                status: 'done',
                tool: 'read',
                params: { path: 'packages/frontend/ui/src/collapsible-split/index.tsx' },
                startedAt: base + 1600,
                endedAt: base + 2600,
                durationMs: 1000,
              },
            ],
          },
          {
            id: 'subagent-summary',
            kind: 'subagent',
            title: 'Draft summary sections',
            status: 'waiting_confirm',
            liveStep: {
              id: 'summary-step',
              status: 'waiting_confirm',
              label: 'Waiting for approval on two sections',
            },
            startedAt: base + 3000,
            endedAt: base + 9000,
            durationMs: 6000,
            result: 'Two sections need review',
          },
        ],
      },
      {
        id: 'task-review',
        kind: 'task',
        title: 'Collect review decisions',
        status: 'waiting_confirm',
        liveStep: {
          id: 'review-step',
          status: 'waiting_confirm',
          label: 'Awaiting approval for 2 changes',
        },
        startedAt: base + 9000,
      },
      {
        id: 'task-publish',
        kind: 'task',
        title: 'Publish snapshot',
        status: 'queued',
        liveStep: { id: 'publish-step', status: 'queued', label: 'Queued after review' },
      },
      {
        id: 'task-verify',
        kind: 'task',
        title: 'Verify signature',
        status: 'done',
        liveStep: { id: 'verify-step', status: 'done', label: 'Checksums matched' },
        startedAt: base + 5000,
        endedAt: base + 8600,
        durationMs: 3600,
        result: 'All 14 artifacts verified',
        children: [
          {
            id: 'tool-checksum',
            kind: 'tool',
            title: 'Compare checksums',
            status: 'done',
            tool: 'verify',
            params: { algorithm: 'sha256' },
            startedAt: base + 5000,
            endedAt: base + 8600,
            durationMs: 3600,
            result: '14 matched',
          },
        ],
      },
    ],
  },
  {
    id: 'history',
    label: 'Needs attention',
    kind: 'archive',
    summary: { total: 1 },
    nodes: [
      {
        id: 'task-failed',
        kind: 'task',
        title: 'Upload preview bundle',
        status: 'error',
        liveStep: { id: 'failed-step', status: 'error', label: 'Connection closed before upload' },
        startedAt: base + 2000,
        endedAt: base + 2640,
        durationMs: 640,
        error: 'Remote closed the connection after 2 retries.',
      },
    ],
  },
]

const traceNodes: readonly WorkTraceNode[] = groups.flatMap(group => group.nodes)
const scenarios = [
  { id: 'sidebar', label: 'Sidebar' },
  { id: 'detailed', label: 'Detailed tree' },
  { id: 'trace', label: 'Trace workbench' },
] as const
export type Scenario = (typeof scenarios)[number]['id']

export default function App({ initialScenario = 'trace', context = '' }: { initialScenario?: Scenario; context?: string } = {}) {
  const [scenario, setScenario] = useState<Scenario>(initialScenario)
  const [active, setActive] = useState<string | null>('task-plan')
  const [opened, setOpened] = useState<string | null>(null)
  return (
    <Stack gap="gap" className="ac-WorkTraceExample">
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
        {opened && <span className="ac-WorkTraceExample-note">Opened details for {opened}</span>}
      </Inline>
      {scenario === 'sidebar' && (
        <div className="ac-WorkTraceExample-sidebar">
          <div className="ac-WorkTraceExample-sidebarHeader">
            <span className="ac-WorkTraceExample-sidebarTitle">Agent dispatch</span>
            <StatusBadge status="info" label="1 running" />
          </div>
          <WorkDispatchTree
            label="Agent dispatch"
            groups={groups}
            variant="compact"
            activeId={active}
            onSelect={setActive}
            onOpenDetail={setOpened}
            openDetailLabel="Details"
          />
        </div>
      )}
      {scenario === 'detailed' && (
        <WorkDispatchTree
          label="Agent dispatch detailed"
          groups={groups}
          variant="detailed"
          defaultExpandedIds={['task-plan', 'tool-search']}
          activeId={active}
          onSelect={setActive}
          onOpenDetail={setOpened}
          openDetailLabel="Details"
        />
      )}
      {scenario === 'trace' && (
        <ExecutionTracePanel
          label={context ? context + ' execution trace' : 'Execution trace'}
          nodes={traceNodes}
          defaultSelectedId="tool-search"
        />
      )}
    </Stack>
  )
}
