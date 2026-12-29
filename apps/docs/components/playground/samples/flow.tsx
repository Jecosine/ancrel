'use client'

import { useState } from 'react'
import {
  StageFlowCanvas,
  type FlowLane,
  type FlowNode,
  type FlowStage,
  type WireStyle,
} from '@ancrel/flow'
import '@ancrel/flow/styles.css'

const STAGES: FlowStage[] = [
  { index: 1, label: 'Ingestion', scope: 'Data', scopeTone: 'info', description: 'Source snapshot intake and partitioning' },
  { index: 2, label: 'Preparation', scope: 'Data', scopeTone: 'info', description: 'Schema validation and deduplication' },
  { index: 3, label: 'Training', scope: 'Model', scopeTone: 'accent', description: 'Baseline run and feature sweeps' },
  { index: 4, label: 'Validation', scope: 'Verify', scopeTone: 'warning', description: 'Offline evaluation and release gates' },
  { index: 5, label: 'Rollout', scope: 'Release', scopeTone: 'success', description: 'Serial canary, shadow diff, and promotion' },
  { index: 6, label: 'Delivery', scope: 'Release', scopeTone: 'success', description: 'Published model card and release notes' },
]

const LANES: FlowLane[] = [
  { id: 'data', label: 'Data pipeline', order: 0 },
  { id: 'model', label: 'Model training', order: 1 },
  { id: 'release', label: 'Release ops', order: 2 },
]

const INITIAL_NODES: FlowNode[] = [
  {
    id: 'ingest',
    lane: 'data',
    stage: 1,
    kind: 'prerequisite',
    title: 'Dataset ingestion',
    summary: 'Capture immutable training and evaluation snapshots with checksum verification.',
    status: 'done',
    selectedOutcome: 'clean',
    exits: [
      { key: 'clean', label: 'Verified snapshot', targetIds: ['validate-schema', 'dedupe'] },
      { key: 'raw', label: 'Fallback sample', targetId: 'fallback-sample' },
    ],
  },
  {
    id: 'validate-schema',
    lane: 'data',
    stage: 2,
    kind: 'task',
    title: 'Schema validation',
    summary: 'Verify column types, label distributions, and null ratios across splits.',
    status: 'done',
    exits: [{ key: 'next', label: 'Pass to baseline', targetId: 'train-base' }],
  },
  {
    id: 'dedupe',
    lane: 'data',
    stage: 2,
    kind: 'task',
    title: 'Deduplication pass',
    summary: 'Remove exact and near-duplicate records before training splits are frozen.',
    status: 'done',
    exits: [{ key: 'next', label: 'Feed training runs', targetIds: ['train-base', 'feature-sweep'] }],
  },
  {
    id: 'dedupe-hash',
    parentId: 'dedupe',
    isSubNode: true,
    lane: 'data',
    stage: 2,
    kind: 'task',
    title: 'MinHash indexing',
    summary: 'Compute shingles and bucket signatures across shards.',
    status: 'done',
    exits: [{ key: 'split', label: 'Fan out', targetIds: ['dedupe-near', 'dedupe-cross'] }],
  },
  {
    id: 'dedupe-near',
    parentId: 'dedupe',
    isSubNode: true,
    lane: 'data',
    stage: 2,
    kind: 'task',
    title: 'Near-dup clustering',
    summary: 'Cluster candidates above 0.92 Jaccard similarity.',
    status: 'done',
    exits: [{ key: 'join', label: 'Merge', targetId: 'dedupe-merge' }],
  },
  {
    id: 'dedupe-cross',
    parentId: 'dedupe',
    isSubNode: true,
    lane: 'data',
    stage: 2,
    kind: 'checkpoint',
    title: 'Cross-split leak check',
    summary: 'Confirm zero overlap between train and holdout splits.',
    status: 'done',
    exits: [{ key: 'join', label: 'Merge', targetId: 'dedupe-merge' }],
  },
  {
    id: 'dedupe-merge',
    parentId: 'dedupe',
    isSubNode: true,
    lane: 'data',
    stage: 2,
    kind: 'task',
    title: 'Freeze clean manifest',
    summary: 'Write deduplicated shard index and audit counts.',
    status: 'done',
    exits: [],
  },
  {
    id: 'fallback-sample',
    lane: 'data',
    stage: 2,
    kind: 'task',
    title: 'Fallback sample',
    summary: 'Bounded smoke subset used only when the full snapshot fails integrity checks.',
    status: 'planned',
    narrowedState: 'excluded',
    exits: [{ key: 'next', label: 'Smoke run', targetId: 'train-base' }],
  },
  {
    id: 'train-base',
    lane: 'model',
    stage: 3,
    kind: 'task',
    title: 'Baseline training',
    summary: 'Train reproducible reference model using locked hyperparameters.',
    status: 'done',
    mergeTag: '2 inputs',
    exits: [{ key: 'next', label: 'Evaluate', targetId: 'eval-suite' }],
  },
  {
    id: 'feature-sweep',
    lane: 'model',
    stage: 3,
    kind: 'task',
    title: 'Feature ablation sweep',
    summary: 'Compare candidate feature groups against the reference checkpoint.',
    status: 'active',
    exits: [{ key: 'next', label: 'Evaluate', targetId: 'eval-suite' }],
  },
  {
    id: 'eval-suite',
    lane: 'model',
    stage: 4,
    kind: 'task',
    title: 'Offline evaluation',
    summary: 'Run accuracy, calibration, and slice regression checks on locked holdout sets.',
    status: 'active',
    exits: [
      { key: 'pass', label: 'Proceed to gates', targetIds: ['safety-gate', 'latency-check'] },
      { key: 'retrain', label: 'Loop back to baseline', targetId: 'train-base' },
    ],
  },
  {
    id: 'safety-gate',
    lane: 'model',
    stage: 4,
    kind: 'gate',
    title: 'Safety review gate',
    summary: 'Manual sign-off before releasing traffic beyond internal staging.',
    status: 'planned',
    exits: [
      { key: 'approve', label: 'Approve canary', targetId: 'canary' },
      { key: 'hold', label: 'Hold & record audit', targetId: 'audit-log' },
    ],
  },
  {
    id: 'latency-check',
    lane: 'model',
    stage: 4,
    kind: 'checkpoint',
    title: 'P95 latency budget',
    summary: 'Confirm serving latency stays under 45 ms at target concurrency.',
    status: 'done',
    exits: [{ key: 'next', label: 'Ready for canary', targetId: 'canary' }],
  },
  {
    id: 'canary',
    lane: 'release',
    stage: 5,
    kind: 'handoff',
    title: 'Canary rollout (5%)',
    summary: 'Route 5% of production traffic to the candidate model with auto-rollback.',
    status: 'active',
    exits: [{ key: 'next', label: 'Compare shadow', targetId: 'shadow-diff' }],
  },
  {
    id: 'shadow-diff',
    lane: 'release',
    stage: 5,
    kind: 'task',
    title: 'Shadow diff monitor',
    summary: 'Measure prediction drift and error spikes against live baseline responses.',
    status: 'planned',
    exits: [{ key: 'next', label: 'Promote', targetId: 'promote' }],
  },
  {
    id: 'promote',
    lane: 'release',
    stage: 5,
    kind: 'task',
    title: 'Full traffic promotion',
    summary: 'Shift 100% of serving endpoints and archive the previous version tag.',
    status: 'planned',
    exits: [{ key: 'next', label: 'Publish notes', targetId: 'release-notes' }],
  },
  {
    id: 'audit-log',
    lane: 'release',
    stage: 5,
    kind: 'task',
    title: 'Hold audit record',
    summary: 'Document blocking regressions and schedule a follow-up evaluation window.',
    status: 'planned',
    narrowedState: 'excluded',
    exits: [],
  },
  {
    id: 'release-notes',
    lane: 'release',
    stage: 6,
    kind: 'deliverable',
    title: 'Published release',
    summary: 'Release changelog, model card, and benchmark report available to consumers.',
    status: 'planned',
    exits: [],
  },
]

export function Sample({
  wireStyle = 'orthogonal',
  viewMode = 'narrowed',
  showInspector = true,
  expandSubDag = false,
  expandRollout = false,
  ariaLabel = 'Release validation pipeline playground',
}: {
  wireStyle?: WireStyle
  viewMode?: 'narrowed' | 'full'
  showInspector?: boolean
  expandSubDag?: boolean
  expandRollout?: boolean
  ariaLabel?: string
}) {
  const [nodes, setNodes] = useState<FlowNode[]>(INITIAL_NODES)
  const [localWireStyle, setLocalWireStyle] = useState<WireStyle>(wireStyle)
  const [localViewMode, setLocalViewMode] = useState<'narrowed' | 'full'>(viewMode)
  const [expandedStageIds, setExpandedStageIds] = useState<number[]>(expandRollout ? [5] : [])
  const [expandedSubDagIds, setExpandedSubDagIds] = useState<string[]>(expandSubDag ? ['dedupe'] : [])

  const handleSelectExit = (node: FlowNode, exitKey: string | null) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === node.id ? { ...n, selectedOutcome: exitKey } : n)),
    )
  }

  return (
    <StageFlowCanvas
      nodes={nodes}
      stages={STAGES}
      lanes={LANES}
      wireStyle={localWireStyle}
      onWireStyleChange={setLocalWireStyle}
      viewMode={localViewMode}
      onViewModeChange={setLocalViewMode}
      expandedStageIds={expandedStageIds}
      onStageExpandChange={setExpandedStageIds}
      expandedSubDagIds={expandedSubDagIds}
      onSubDagExpandChange={setExpandedSubDagIds}
      onSelectExit={handleSelectExit}
      defaultCollapsedGates={['latency-check']}
      showInspector={showInspector}
      height={460}
      ariaLabel={ariaLabel}
    />
  )
}
