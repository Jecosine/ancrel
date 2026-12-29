// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  buildCrossLaneJumpPills,
  buildRoundedOrthogonalPath,
  classifyEdgeSemanticState,
  countNonEndpointIntersections,
  getExitTargetIds,
  greedyIntervalColoring,
  isCollapsibleGateKind,
  measureMinVerticalLaneSpacing,
  requiredGapForLanes,
  routeEdges,
  segmentIntersectsRect,
  sortNodesInColumnTopologically,
  type Rect,
  type RoutingEdgeInput,
  type RoutingNodeInput,
} from '../src/core'

function mkRect(left: number, top: number, width = 236, height = 160): Rect {
  return { left, top, right: left + width, bottom: top + height, width, height }
}

function mkNode(
  id: string,
  col: number,
  top: number,
  lane = 'core',
  laneOrder = 0,
  height = 160,
  gap = 60,
): RoutingNodeInput {
  const width = 236
  const left = col * (width + gap)
  return {
    id,
    lane,
    laneOrder,
    stageIndex: col + 1,
    colIndex: col,
    rect: mkRect(left, top, width, height),
    narrowedState: 'surviving',
  }
}

describe('routing core', () => {
  it('separates 5-way converging merge with >= 9px lane spacing and distinct staggered in-ports', () => {
    const nodes: RoutingNodeInput[] = [
      mkNode('s1', 0, 0),
      mkNode('s2', 0, 190),
      mkNode('s3', 0, 380),
      mkNode('s4', 0, 570),
      mkNode('s5', 0, 760),
      mkNode('dst', 1, 320, 'core', 0, 180),
    ]
    const gap = requiredGapForLanes(5, 0, 60, 10)
    expect(gap).toBe(74)
    nodes[5].rect = mkRect(236 + gap, 320, 236, 180)

    const edges: RoutingEdgeInput[] = nodes.slice(0, 5).map((n, i) => ({
      id: `${n.id}:A:dst`,
      sourceId: n.id,
      exitKey: 'A',
      targetId: 'dst',
      sourceLane: 'core',
      targetLane: 'core',
      sourceCol: 0,
      targetCol: 1,
      active: true,
      crossLane: false,
      portY: n.rect.top + 110 + (i % 2) * 14,
    }))

    const res = routeEdges(nodes, edges, { baseGap: 60, minLaneSpacing: 10 })
    expect(res.edges).toHaveLength(5)
    expect(res.columnGaps[0].concurrentLanes).toBeGreaterThanOrEqual(2)
    expect(res.columnGaps[0].concurrentLanes).toBeLessThanOrEqual(5)
    expect(res.columnGaps[0].gapPx).toBe(
      requiredGapForLanes(res.columnGaps[0].concurrentLanes, 0, 60, 10),
    )

    for (const e of res.edges) {
      const src = nodes.find((n) => n.id === e.sourceId)!
      expect(e.x1).toBe(src.rect.right)
      expect(e.x2).toBe(nodes[5].rect.left)
    }

    const ys = res.edges.map((e) => e.targetPortY).sort((a, b) => a - b)
    for (let i = 1; i < ys.length; i += 1) {
      expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(7.9)
    }
    expect(measureMinVerticalLaneSpacing(res.edges)).toBeGreaterThanOrEqual(9)
    expect(countNonEndpointIntersections(res.edges, nodes, 6)).toEqual([])
  })

  it('routes same-column, skip-column, and backward edges with zero card intersections', () => {
    const gap = 72
    const nodes: RoutingNodeInput[] = [
      mkNode('c0_top', 0, 0, 'build', 0, 150, gap),
      mkNode('c0_bot', 0, 200, 'build', 0, 150, gap),
      mkNode('c1_mid', 1, 0, 'build', 0, 180, gap),
      mkNode('c2_top', 2, 0, 'build', 0, 150, gap),
      mkNode('c3_end', 3, 200, 'release', 1, 150, gap),
    ]

    const edges: RoutingEdgeInput[] = [
      {
        id: 'same',
        sourceId: 'c0_top',
        exitKey: 'A',
        targetId: 'c0_bot',
        sourceLane: 'build',
        targetLane: 'build',
        sourceCol: 0,
        targetCol: 0,
        active: true,
        crossLane: false,
        portY: 110,
      },
      {
        id: 'skip',
        sourceId: 'c0_top',
        exitKey: 'B',
        targetId: 'c2_top',
        sourceLane: 'build',
        targetLane: 'build',
        sourceCol: 0,
        targetCol: 2,
        active: true,
        crossLane: false,
        portY: 130,
      },
      {
        id: 'back',
        sourceId: 'c3_end',
        exitKey: 'A',
        targetId: 'c1_mid',
        sourceLane: 'release',
        targetLane: 'build',
        sourceCol: 3,
        targetCol: 1,
        active: false,
        crossLane: true,
        portY: 310,
      },
    ]

    const res = routeEdges(nodes, edges, { baseGap: gap, obstacleMargin: 6, minLaneSpacing: 10 })
    expect(res.edges).toHaveLength(3)
    expect(res.edges.find((e) => e.key === 'same')?.kind).toBe('same_col')
    expect(res.edges.find((e) => e.key === 'skip')?.kind).toBe('skip')
    expect(res.edges.find((e) => e.key === 'back')?.kind).toBe('backward')
    expect(countNonEndpointIntersections(res.edges, nodes, 6)).toEqual([])
  })

  it('routes 1:N fan-out onto a single shared vertical trunk', () => {
    const gap = 64
    const nodes: RoutingNodeInput[] = [
      mkNode('root', 0, 120, 'build', 0, 180, gap),
      mkNode('t1', 1, 0, 'build', 0, 150, gap),
      mkNode('t2', 1, 180, 'build', 0, 150, gap),
      mkNode('t3', 1, 360, 'build', 0, 150, gap),
    ]
    const edges: RoutingEdgeInput[] = ['t1', 't2', 't3'].map((tid) => ({
      id: `root:B:${tid}`,
      sourceId: 'root',
      exitKey: 'B',
      targetId: tid,
      sourceLane: 'build',
      targetLane: 'build',
      sourceCol: 0,
      targetCol: 1,
      active: true,
      crossLane: false,
      portY: 230,
    }))

    const res = routeEdges(nodes, edges, { baseGap: gap })
    expect(res.edges).toHaveLength(3)
    const trunkXs = res.edges.map((e) => Math.round(e.points[1].x * 10))
    expect(new Set(trunkXs).size).toBe(1)
    expect(countNonEndpointIntersections(res.edges, nodes, 6)).toEqual([])
    expect(measureMinVerticalLaneSpacing(res.edges)).toBe(Number.POSITIVE_INFINITY)
  })

  it('expands column gap dynamically when concurrent vertical lanes L > 3', () => {
    expect(requiredGapForLanes(1)).toBe(60)
    expect(requiredGapForLanes(3)).toBe(60)
    expect(requiredGapForLanes(4)).toBe(64)
    expect(requiredGapForLanes(6)).toBe(84)
    expect(requiredGapForLanes(8)).toBe(104)
  })

  it('colors overlapping vertical intervals into disjoint lanes', () => {
    const { laneById, laneCount } = greedyIntervalColoring([
      { id: 'a', yMin: 10, yMax: 100 },
      { id: 'b', yMin: 50, yMax: 140 },
      { id: 'c', yMin: 110, yMax: 200 },
    ])
    expect(laneCount).toBe(2)
    expect(laneById.get('a')).toBe(0)
    expect(laneById.get('b')).toBe(1)
    expect(laneById.get('c')).toBe(0)
  })

  it('builds cross-lane jump pills for focused lane scope including 1:N exits', () => {
    const nodes = [
      {
        id: 'n-eval',
        lane: 'train',
        stage: 3,
        title: 'Offline evaluation',
        narrowedState: 'surviving' as const,
        exits: [{ key: 'A', targetIds: ['n-gate', 'n-shadow'] }],
      },
      {
        id: 'n-gate',
        lane: 'verify',
        stage: 4,
        title: 'Safety gate',
        narrowedState: 'surviving' as const,
        exits: [],
      },
      {
        id: 'n-shadow',
        lane: 'verify',
        stage: 4,
        title: 'Shadow deploy',
        narrowedState: 'surviving' as const,
        exits: [],
      },
    ]

    expect(getExitTargetIds(nodes[0].exits[0])).toEqual(['n-gate', 'n-shadow'])
    expect(buildCrossLaneJumpPills(nodes, 'all', 'full')).toHaveLength(0)

    const outPills = buildCrossLaneJumpPills(nodes, 'train', 'narrowed')
    expect(outPills).toHaveLength(2)
    expect(outPills[0].direction).toBe('out')
    expect(outPills[0].label).toContain('verify · Stage 4')

    const inPills = buildCrossLaneJumpPills(nodes, 'verify', 'narrowed')
    expect(inPills).toHaveLength(2)
    expect(inPills[0].direction).toBe('in')
  })

  it('produces valid rounded orthogonal SVG paths with Q commands', () => {
    const d = buildRoundedOrthogonalPath(
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 80 },
        { x: 60, y: 80 },
      ],
      8,
    )
    expect(d.startsWith('M 0 0 ')).toBe(true)
    expect(d).toContain(' Q 30 0 ')
    expect(d).toContain(' Q 30 80 ')
    expect(d.endsWith('L 60 80')).toBe(true)
  })

  it('detects segment vs inflated rect intersection accurately', () => {
    const rect = mkRect(100, 100, 100, 100)
    expect(segmentIntersectsRect({ x: 0, y: 95 }, { x: 250, y: 95 }, rect, 6)).toBe(true)
    expect(segmentIntersectsRect({ x: 0, y: 90 }, { x: 250, y: 90 }, rect, 6)).toBe(false)
    expect(segmentIntersectsRect({ x: 150, y: 0 }, { x: 150, y: 300 }, rect, 6)).toBe(true)
    expect(segmentIntersectsRect({ x: 90, y: 0 }, { x: 90, y: 300 }, rect, 6)).toBe(false)
  })

  it('routes a 6-stage branching pipeline with 0 intersections and >= 9px spacing', () => {
    const gap = 72
    const nodes: RoutingNodeInput[] = [
      mkNode('ingest', 0, 100, 'data', 0, 175, gap),
      mkNode('schema', 1, 0, 'data', 0, 155, gap),
      mkNode('dedupe', 1, 185, 'data', 0, 155, gap),
      mkNode('balance', 1, 370, 'data', 0, 155, gap),
      mkNode('fallback', 1, 555, 'data', 0, 110, gap),
      mkNode('train', 2, 60, 'model', 1, 160, gap),
      mkNode('ablate', 2, 260, 'model', 1, 160, gap),
      mkNode('bench', 3, 20, 'verify', 2, 165, gap),
      mkNode('gate', 3, 220, 'verify', 2, 165, gap),
      mkNode('canary', 4, 60, 'release', 3, 160, gap),
      mkNode('shadow', 4, 260, 'release', 3, 160, gap),
      mkNode('rollout', 5, 60, 'release', 3, 160, gap),
      mkNode('report', 5, 260, 'release', 3, 160, gap),
    ]

    const specs: Array<[string, string, string, boolean]> = [
      ['ingest', 'B', 'schema', true],
      ['ingest', 'B', 'dedupe', true],
      ['ingest', 'B', 'balance', true],
      ['ingest', 'C', 'fallback', false],
      ['schema', 'A', 'train', true],
      ['balance', 'A', 'train', true],
      ['dedupe', 'B', 'ablate', true],
      ['dedupe', 'A', 'ablate', false],
      ['train', 'A', 'bench', true],
      ['train', 'A', 'gate', true],
      ['ablate', 'A', 'gate', true],
      ['gate', 'A', 'canary', true],
      ['gate', 'A', 'shadow', true],
      ['canary', 'A', 'shadow', true],
      ['shadow', 'A', 'rollout', true],
      ['rollout', 'A', 'report', true],
    ]

    const byId = new Map(nodes.map((n) => [n.id, n]))
    const edges: RoutingEdgeInput[] = specs.map(([s, key, t, active]) => {
      const sn = byId.get(s)!
      const tn = byId.get(t)!
      const exitOffset = key === 'A' ? 95 : key === 'B' ? 122 : 148
      return {
        id: `${s}:${key}:${t}`,
        sourceId: s,
        exitKey: key,
        targetId: t,
        sourceLane: sn.lane,
        targetLane: tn.lane,
        sourceCol: sn.colIndex,
        targetCol: tn.colIndex,
        active,
        crossLane: sn.lane !== tn.lane,
        portY: sn.rect.top + Math.min(sn.rect.height - 20, exitOffset),
      }
    })

    const res = routeEdges(nodes, edges, { baseGap: gap, minLaneSpacing: 10, obstacleMargin: 6 })
    expect(res.edges).toHaveLength(specs.length)
    expect(countNonEndpointIntersections(res.edges, nodes, 6)).toEqual([])
    expect(measureMinVerticalLaneSpacing(res.edges)).toBeGreaterThanOrEqual(9)
    const intoAblate = res.edges.filter((e) => e.targetId === 'ablate').map((e) => e.targetPortY)
    expect(intoAblate).toHaveLength(2)
    expect(Math.abs(intoAblate[0] - intoAblate[1])).toBeGreaterThanOrEqual(8)
  })

  it('supports smooth bezier wires with flat stubs and respects topCorridorCeilingY', () => {
    const gap = 64
    const width = 236
    const nodes: RoutingNodeInput[] = [
      mkNode('c0_top', 0, 90, 'data', 0, 140, gap),
      mkNode('c0_bot', 0, 270, 'data', 0, 140, gap),
      mkNode('c1_top', 1, 90, 'data', 0, 140, gap),
      mkNode('c5_top', 5, 90, 'release', 1, 140, gap),
      mkNode('c5_bot', 5, 270, 'release', 1, 140, gap),
    ]
    const headers: Rect[] = [0, 1, 5].map((c) => {
      const left = c * (width + gap)
      return { left, top: 28, right: left + width, bottom: 72, width, height: 44 }
    })
    const ceilingY = 12
    const edges: RoutingEdgeInput[] = [
      { id: 'c0_top:A:c0_bot', sourceId: 'c0_top', exitKey: 'A', targetId: 'c0_bot', sourceLane: 'data', targetLane: 'data', sourceCol: 0, targetCol: 0, active: true, crossLane: false, portY: 120 },
      { id: 'c5_top:A:c5_bot', sourceId: 'c5_top', exitKey: 'A', targetId: 'c5_bot', sourceLane: 'release', targetLane: 'release', sourceCol: 5, targetCol: 5, active: true, crossLane: false, portY: 120 },
      { id: 'c0_top:B:c1_top', sourceId: 'c0_top', exitKey: 'B', targetId: 'c1_top', sourceLane: 'data', targetLane: 'data', sourceCol: 0, targetCol: 1, active: true, crossLane: false, portY: 160 },
    ]

    for (const wireStyle of ['orthogonal', 'bezier'] as const) {
      const res = routeEdges(nodes, edges, { baseGap: gap, wireStyle, topCorridorCeilingY: ceilingY })
      for (const e of res.edges) {
        for (const h of headers) {
          for (let i = 0; i < e.points.length - 1; i += 1) {
            expect(segmentIntersectsRect(e.points[i], e.points[i + 1], h, 11.99)).toBe(false)
          }
        }
        if (wireStyle === 'bezier') {
          const exitMatch = e.d.match(/^M ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+)/)
          expect(exitMatch).toBeTruthy()
          expect(Number(exitMatch![4])).toBe(Number(exitMatch![2]))
          const exitLen = Number(exitMatch![3]) - Number(exitMatch![1])
          expect(exitLen).toBeGreaterThanOrEqual(11.99)
          expect(exitLen).toBeLessThanOrEqual(18.01)

          const landMatch = e.d.match(/, ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+)$/)
          expect(landMatch).toBeTruthy()
          const landLen = Number(landMatch![3]) - Number(landMatch![1])
          expect(landLen).toBeGreaterThanOrEqual(11.99)
          expect(landLen).toBeLessThanOrEqual(18.01)
        }
      }
    }
  })

  it('sorts intra-column nodes topologically and breaks cycles safely', () => {
    const chain = [
      { id: 'step-2', lane: 'release', exits: [{ targetIds: ['step-3'] }] },
      { id: 'step-1', lane: 'release', exits: [{ targetIds: ['step-2'] }] },
      { id: 'step-3', lane: 'release', exits: [] },
    ]
    expect(sortNodesInColumnTopologically(chain).map((n) => n.id)).toEqual([
      'step-1',
      'step-2',
      'step-3',
    ])

    const cyclic = [
      { id: 'n-b', lane: 'a', exits: [{ targetIds: ['n-a'] }] },
      { id: 'n-a', lane: 'a', exits: [{ targetIds: ['n-b'] }] },
      { id: 'n-c', lane: 'a', exits: [{ targetIds: ['n-a'] }] },
    ]
    const sorted = sortNodesInColumnTopologically(cyclic).map((n) => n.id)
    expect(sorted).toHaveLength(3)
    expect(sorted[0]).toBe('n-c')
    expect(new Set(sorted).size).toBe(3)
  })

  it('classifies edge semantic states and collapsible gate kinds honestly', () => {
    expect(isCollapsibleGateKind('gate')).toBe(true)
    expect(isCollapsibleGateKind('checkpoint')).toBe(true)
    expect(isCollapsibleGateKind('handoff')).toBe(true)
    expect(isCollapsibleGateKind('task')).toBe(false)
    expect(isCollapsibleGateKind('custom_gate', ['custom_gate'])).toBe(true)

    expect(
      classifyEdgeSemanticState({
        sourceStatus: 'done',
        sourceNarrowedState: 'surviving',
        targetNarrowedState: 'surviving',
        exitCount: 1,
        exitKey: 'next',
        selectedOutcome: null,
      }),
    ).toBe('decided')

    expect(
      classifyEdgeSemanticState({
        sourceStatus: 'planned',
        sourceNarrowedState: 'surviving',
        targetNarrowedState: 'surviving',
        exitCount: 1,
        exitKey: 'next',
        selectedOutcome: null,
      }),
    ).toBe('planned')

    expect(
      classifyEdgeSemanticState({
        sourceStatus: 'active',
        sourceNarrowedState: 'surviving',
        targetNarrowedState: 'surviving',
        exitCount: 2,
        exitKey: 'A',
        selectedOutcome: null,
      }),
    ).toBe('unselected')

    expect(
      classifyEdgeSemanticState({
        sourceStatus: 'active',
        sourceNarrowedState: 'surviving',
        targetNarrowedState: 'surviving',
        exitCount: 2,
        exitKey: 'B',
        selectedOutcome: 'A',
      }),
    ).toBe('excluded')
  })

  it('routes a 6-exit fan-out node with zero card intersections', () => {
    const nodes: RoutingNodeInput[] = [
      {
        id: 'hub',
        lane: 'core',
        laneOrder: 0,
        stageIndex: 1,
        colIndex: 0,
        rect: mkRect(0, 200, 260, 280),
        narrowedState: 'surviving',
      },
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((k, i) => ({
        id: `branch-${k}`,
        lane: 'core',
        laneOrder: 0,
        stageIndex: 2,
        colIndex: 1,
        rect: mkRect(380, 20 + i * 110, 260, 80),
        narrowedState: 'surviving' as const,
      })),
    ]
    const edges: RoutingEdgeInput[] = ['A', 'B', 'C', 'D', 'E', 'F'].map((k, i) => ({
      id: `hub:${k}->branch-${k}`,
      sourceId: 'hub',
      exitKey: k,
      targetId: `branch-${k}`,
      sourceLane: 'core',
      targetLane: 'core',
      sourceCol: 0,
      targetCol: 1,
      active: true,
      crossLane: false,
      portY: 240 + i * 36,
    }))
    const res = routeEdges(nodes, edges, { wireStyle: 'orthogonal', obstacleMargin: 6 })
    expect(res.edges).toHaveLength(6)
    expect(countNonEndpointIntersections(res.edges, nodes, 6)).toEqual([])
    for (const edge of res.edges) {
      expect(edge.x1).toBe(260)
    }
  })

  it('routes around expanded sub-DAG container frame obstacles', () => {
    const nodes: RoutingNodeInput[] = [
      mkNode('left', 0, 120, 'core', 0, 100, 60),
      mkNode('sub-in', 1, 140, 'core', 0, 80, 60),
      mkNode('right', 2, 120, 'core', 0, 100, 60),
    ]
    const edges: RoutingEdgeInput[] = [
      {
        id: 'skip-over-frame',
        sourceId: 'left',
        exitKey: 'skip',
        targetId: 'right',
        sourceLane: 'core',
        targetLane: 'core',
        sourceCol: 0,
        targetCol: 2,
        active: true,
        crossLane: false,
        portY: 160,
      },
    ]
    const frameRect = mkRect(280, 80, 268, 220)
    const res = routeEdges(nodes, edges, {
      baseGap: 60,
      extraFrameObstacles: [{ id: 'parent', rect: frameRect, memberIds: new Set(['sub-in']) }],
    })
    expect(res.edges).toHaveLength(1)
    const pts = res.edges[0].points
    for (let i = 0; i < pts.length - 1; i += 1) {
      expect(segmentIntersectsRect(pts[i], pts[i + 1], frameRect, 6)).toBe(false)
    }
  })
})
