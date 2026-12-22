import { useState } from 'react'
import {
  PolicyResolutionList,
  ScopePolicyMatrix,
  type PolicyResolutionEvent,
  type PolicyTierOption,
  type ScopePolicyNode,
  type ScopePolicyOverride,
} from '@ancrel/workspace'

type Tier = 'low' | 'medium' | 'high' | 'all'

const tiers: readonly PolicyTierOption<Tier>[] = [
  { id: 'low', label: 'Low', tone: 'neutral' },
  { id: 'medium', label: 'Medium', tone: 'info' },
  { id: 'high', label: 'High', tone: 'warning' },
  { id: 'all', label: 'Everything', tone: 'success' },
]

const scopeNodes: readonly ScopePolicyNode<Tier>[] = [
  {
    id: 'host',
    kind: 'host',
    label: 'Local host',
    meta: 'this device',
    children: [
      {
        id: 'workspace',
        kind: 'workspace',
        label: 'Atlas console',
        children: [
          { id: 'session-a', kind: 'session', label: 'Release planning' },
          { id: 'session-b', kind: 'session', label: 'Build triage' },
        ],
      },
    ],
  },
]

const events: readonly PolicyResolutionEvent[] = [
  {
    id: 'event-1',
    at: '14:02:11',
    scopeId: 'session-b',
    scopePath: 'Local host / Atlas console / Build triage',
    eventKind: 'status',
    summary: 'Build moved to failed',
    outcome: 'delivered',
    outcomeLabel: 'Delivered',
    outcomeTone: 'success',
    matchedRule: 'Build triage · High',
  },
]

export function Sample({ variant }: { variant: 'compact' | 'detailed' }) {
  const [overrides, setOverrides] = useState<Record<string, ScopePolicyOverride<Tier>>>({
    'session-b': { subscribed: true, tier: 'high' },
  })
  return (
    <>
      <ScopePolicyMatrix<Tier>
        label="Policy preview"
        scopeNodes={scopeNodes}
        tiers={tiers}
        defaultPolicy={{ subscribed: true, tier: 'medium' }}
        overrides={overrides}
        onOverrideChange={(id, next) => setOverrides(previous => ({ ...previous, [id]: next }))}
        onResetOverride={id => setOverrides(previous => {
          const next = { ...previous }
          delete next[id]
          return next
        })}
        variant={variant}
      />
      {variant === 'detailed' && <PolicyResolutionList label="Resolved events" events={events} />}
    </>
  )
}
