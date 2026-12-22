import { WorkDispatchTree, type WorkGroup } from '@ancrel/workspace'

const groups: readonly WorkGroup[] = [
  {
    id: 'active',
    label: 'Dispatch',
    summary: { running: 1, total: 2 },
    nodes: [
      {
        id: 'plan',
        kind: 'task',
        title: 'Plan release notes',
        status: 'running',
        liveStep: { id: 'plan-step', status: 'running', label: 'Reading changed files', startedAt: Date.now() - 4000 },
        durationMs: 7200,
        children: [
          { id: 'plan-search', kind: 'tool', title: 'Search changed files', status: 'done', tool: 'search', durationMs: 1600, result: '6 files changed' },
          { id: 'plan-summary', kind: 'subagent', title: 'Draft summary sections', status: 'running', durationMs: 4200 },
        ],
      },
      {
        id: 'publish',
        kind: 'task',
        title: 'Publish snapshot',
        status: 'queued',
        liveStep: { id: 'publish-step', status: 'queued', label: 'Queued after review' },
      },
    ],
  },
]

export function Sample({ variant }: { variant: 'compact' | 'detailed' }) {
  return (
    <WorkDispatchTree
      label="Dispatch preview"
      groups={groups}
      variant={variant}
      defaultExpandedIds={variant === 'detailed' ? ['plan'] : undefined}
    />
  )
}
