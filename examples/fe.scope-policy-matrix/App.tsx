'use client'

import { useMemo, useState } from 'react'
import { Badge, Button, Checkbox, ChipBar, Inline, Stack } from '@ancrel/ui'
import {
  PolicyResolutionList,
  ScopePolicyMatrix,
  type PolicyResolutionEvent,
  type PolicyTierOption,
  type ScopePolicyNode,
  type ScopePolicyOverride,
} from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

type Tier = 'quiet' | 'chime' | 'attention' | 'all'

const tiers: readonly PolicyTierOption<Tier>[] = [
  { id: 'quiet', label: 'Quiet', description: 'Record without interrupting', tone: 'neutral' },
  { id: 'chime', label: 'Chime', description: 'Short sound only', tone: 'info' },
  { id: 'attention', label: 'Attention', description: 'Speak when a decision is pending', tone: 'warning' },
  { id: 'all', label: 'All events', description: 'Speak every update', tone: 'success' },
]

const scopeNodes: readonly ScopePolicyNode<Tier>[] = [
  {
    id: 'host-local',
    kind: 'host',
    label: 'Local host',
    meta: 'this device',
    status: { status: 'success', label: 'Online' },
    children: [
      {
        id: 'ws-console',
        kind: 'workspace',
        label: 'Atlas console',
        meta: '/work/atlas',
        children: [
          { id: 'sess-plan', kind: 'session', label: 'Release planning', status: { status: 'info', label: 'Active' } },
          { id: 'sess-triage', kind: 'session', label: 'Build triage', status: { status: 'warning', label: 'Needs reply' } },
        ],
      },
      { id: 'ws-docs', kind: 'workspace', label: 'Docs site', meta: '/work/docs' },
    ],
  },
  {
    id: 'host-paired',
    kind: 'host',
    label: 'Paired host',
    meta: 'ci-02',
    status: { status: 'neutral', label: 'Idle' },
    children: [
      {
        id: 'ws-nightly',
        kind: 'workspace',
        label: 'Nightly build',
        meta: '/srv/nightly',
        children: [
          { id: 'sess-night', kind: 'session', label: 'Nightly run', status: { status: 'success', label: 'Passed' } },
        ],
      },
    ],
  },
]

const parentIds = ['host-local', 'ws-console', 'host-paired', 'ws-nightly']

const events: readonly PolicyResolutionEvent[] = [
  {
    id: 'e1',
    at: '14:02:11',
    scopeId: 'sess-triage',
    scopePath: 'Local host / Atlas console / Build triage',
    eventKind: 'status',
    summary: 'Build #842 moved to failed',
    outcome: 'delivered',
    outcomeLabel: 'Delivered',
    outcomeTone: 'success',
    matchedRule: 'Build triage · All events',
    detail: 'Matched the explicit session override for all events.',
  },
  {
    id: 'e2',
    at: '13:58:40',
    scopeId: 'sess-plan',
    scopePath: 'Local host / Atlas console / Release planning',
    eventKind: 'decision',
    summary: 'Two release notes need approval',
    outcome: 'panel_only',
    outcomeLabel: 'Panel only',
    outcomeTone: 'info',
    matchedRule: 'Atlas console · Attention',
    detail: 'Shown in the panel without a sound prompt.',
  },
  {
    id: 'e3',
    at: '13:54:03',
    scopeId: 'ws-docs',
    scopePath: 'Local host / Docs site',
    eventKind: 'status',
    summary: 'Deploy finished',
    outcome: 'suppressed',
    outcomeLabel: 'Suppressed',
    outcomeTone: 'neutral',
    matchedRule: 'Global default · Quiet',
    detail: 'The scope has no override, so it inherits the quiet default.',
  },
  {
    id: 'e4',
    at: '13:51:27',
    scopeId: 'sess-night',
    scopePath: 'Paired host / Nightly build / Nightly run',
    eventKind: 'error',
    summary: 'Two tests failed in the nightly run',
    outcome: 'queued',
    outcomeLabel: 'Queued',
    outcomeTone: 'warning',
    matchedRule: 'Global default · Chime',
    detail: 'Held until the current spoken summary finishes.',
  },
]

const eventFilters = [
  { id: 'all', label: 'All events' },
  { id: 'status', label: 'Status' },
  { id: 'decision', label: 'Decision' },
  { id: 'error', label: 'Error' },
] as const

const scenarios = [
  { id: 'workbench', label: 'Workbench' },
  { id: 'sidebar', label: 'Sidebar' },
] as const
export type Scenario = (typeof scenarios)[number]['id']

export default function App({ initialScenario = 'workbench', context = '' }: { initialScenario?: Scenario; context?: string } = {}) {
  const [scenario, setScenario] = useState<Scenario>(initialScenario)
  const [overrides, setOverrides] = useState<Record<string, ScopePolicyOverride<Tier>>>({
    'ws-console': { subscribed: true, tier: 'attention' },
    'sess-triage': { subscribed: true, tier: 'all' },
  })
  const [expandedIds, setExpandedIds] = useState<string[]>(parentIds)
  const [eventFilter, setEventFilter] = useState<(typeof eventFilters)[number]['id']>('all')
  const [paused, setPaused] = useState(false)

  const defaultPolicy = useMemo(
    () => (paused ? { subscribed: false, tier: 'quiet' as Tier } : { subscribed: true, tier: 'chime' as Tier }),
    [paused],
  )
  const visibleEvents = useMemo(
    () => events.filter(event => eventFilter === 'all' || event.eventKind === eventFilter),
    [eventFilter],
  )

  function changeOverride(scopeId: string, next: ScopePolicyOverride<Tier>) {
    setOverrides(previous => ({ ...previous, [scopeId]: next }))
  }

  function resetOverride(scopeId: string) {
    setOverrides(previous => {
      const next = { ...previous }
      delete next[scopeId]
      return next
    })
  }

  const filterChips = (
    <Inline gap="tight" wrap>
      <span className="ac-ScopeExample-filterLabel">Event type</span>
      <ChipBar aria-label="Event type">
        {eventFilters.map(item => (
          <Button
            key={item.id}
            size="sm"
            variant="ghost"
            aria-pressed={eventFilter === item.id}
            onClick={() => setEventFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </ChipBar>
    </Inline>
  )

  const actions = (
    <Inline gap="tight" wrap>
      <Checkbox checked={paused} onCheckedChange={setPaused} label="Pause default" />
      <Button size="sm" variant="secondary" onClick={() => setExpandedIds(parentIds)}>Expand all</Button>
      <Button size="sm" variant="secondary" onClick={() => setExpandedIds([])}>Collapse all</Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={Object.keys(overrides).length === 0}
        onClick={() => setOverrides({})}
      >
        Reset overrides
      </Button>
    </Inline>
  )

  const matrix = (
    <ScopePolicyMatrix<Tier>
      label="Notification policies"
      scopeNodes={scopeNodes}
      tiers={tiers}
      defaultPolicy={defaultPolicy}
      overrides={overrides}
      onOverrideChange={changeOverride}
      onResetOverride={resetOverride}
      expandedIds={expandedIds}
      onExpandedChange={(id, open) => {
        setExpandedIds(previous => (
          open ? Array.from(new Set([...previous, id])) : previous.filter(item => item !== id)
        ))
      }}
      variant={scenario === 'sidebar' ? 'compact' : 'detailed'}
      filter={filterChips}
      actions={actions}
    />
  )

  return (
    <Stack gap="gap" className="ac-ScopeExample">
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
        <Inline gap="tight">
          <Badge tone={paused ? 'warning' : 'neutral'} variant="outline">
            {paused ? 'Default paused' : 'Default active'}
          </Badge>
          <Badge variant="outline">{Object.keys(overrides).length} overrides</Badge>
        </Inline>
      </Inline>
      {scenario === 'sidebar' ? (
        <div className="ac-ScopeExample-sidebar">
          <div className="ac-ScopeExample-sidebarHeader">
            <span className="ac-ScopeExample-sidebarTitle">Subscriptions</span>
            <Badge variant="outline">Compact</Badge>
          </div>
          <div className="ac-ScopeExample-sidebarBody">{matrix}</div>
        </div>
      ) : (
        <Stack gap="gap" className="ac-ScopeExample-workbench">
          {matrix}
          <div className="ac-ScopeExample-resolutions">
            <h3 className="ac-ScopeExample-sectionLabel">Recent events and resolved policy</h3>
            <PolicyResolutionList
              label={context ? context + ' recent events and resolved policy' : 'Recent events and resolved policy'}
              events={visibleEvents}
            />
          </div>
        </Stack>
      )}
    </Stack>
  )
}
