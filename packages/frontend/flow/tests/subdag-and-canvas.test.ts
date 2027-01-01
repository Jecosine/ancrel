// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildDynamicSubDagMap,
  classifyBundledSocketState,
  computeIntrinsicCanvasSize,
  computeStageFocusState,
  computeStageSubColumns,
  computeZoomScrollOffset,
  resolveSubChildEffectiveExits,
  type FlowNode,
} from '../src/core'

function mkNode(overrides: Partial<FlowNode> & { id: string }): FlowNode {
  return {
    parentId: null,
    isSubNode: false,
    lane: 'core',
    stage: 1,
    title: overrides.id,
    summary: '',
    status: 'active',
    exits: [],
    selectedOutcome: null,
    narrowedState: 'surviving',
    ...overrides,
  }
}

describe('canvas & sub-DAG helpers', () => {
  it('keeps the content point stationary under the pointer when zooming with container padding', () => {
    const pad = 16
    const gx = 320
    const gy = 180
    const scrollLeft0 = 40
    const scrollTop0 = 25
    const pointerX = pad + gx - scrollLeft0
    const pointerY = pad + gy - scrollTop0

    const nextIn = computeZoomScrollOffset({
      scrollLeft: scrollLeft0,
      scrollTop: scrollTop0,
      pointerX,
      pointerY,
      paddingLeft: pad,
      paddingTop: pad,
      prevZoom: 1,
      nextZoom: 1.54,
    })

    expect(Math.abs(pad + gx * 1.54 - nextIn.left - pointerX)).toBeLessThan(1e-6)
    expect(Math.abs(pad + gy * 1.54 - nextIn.top - pointerY)).toBeLessThan(1e-6)

    const clamped = computeZoomScrollOffset({
      scrollLeft: 0,
      scrollTop: 0,
      pointerX: 8,
      pointerY: 6,
      paddingLeft: pad,
      paddingTop: pad,
      prevZoom: 1,
      nextZoom: 1.54,
    })
    expect(clamped).toEqual({ left: 0, top: 0 })
  })

  it('never classifies excluded or archived sources as decided sockets', () => {
    expect(
      classifyBundledSocketState({
        sourceStatus: 'done',
        sourceNarrowedState: 'excluded',
        exitCount: 2,
        selectedOutcome: 'A',
        targetStates: ['decided'],
      }),
    ).toBe('excluded')

    expect(
      classifyBundledSocketState({
        sourceStatus: 'done',
        sourceNarrowedState: 'archived',
        exitCount: 1,
        selectedOutcome: null,
        targetStates: [],
      }),
    ).toBe('excluded')

    expect(
      classifyBundledSocketState({
        sourceStatus: 'done',
        sourceNarrowedState: 'surviving',
        exitCount: 1,
        selectedOutcome: null,
        targetStates: [],
      }),
    ).toBe('decided')

    expect(
      classifyBundledSocketState({
        sourceStatus: 'planned',
        sourceNarrowedState: 'surviving',
        exitCount: 1,
        selectedOutcome: null,
        targetStates: [],
      }),
    ).toBe('planned')

    expect(
      classifyBundledSocketState({
        sourceStatus: 'done',
        sourceNarrowedState: 'surviving',
        exitCount: 2,
        exitKey: 'raw',
        selectedOutcome: 'clean',
        targetStates: [],
      }),
    ).toBe('excluded')

    expect(
      classifyBundledSocketState({
        sourceStatus: 'done',
        sourceNarrowedState: 'surviving',
        exitCount: 2,
        exitKey: 'clean',
        selectedOutcome: 'clean',
        targetStates: [],
      }),
    ).toBe('decided')

    expect(
      classifyBundledSocketState({
        sourceStatus: 'done',
        sourceNarrowedState: 'surviving',
        exitCount: 2,
        selectedOutcome: null,
        targetStates: [],
      }),
    ).toBe('unselected')
  })

  it('computes stage focus state while ignoring hidden or empty stages', () => {
    expect(
      computeStageFocusState({
        stages: [
          { stageIndex: 1, nodes: [{ narrowedState: 'surviving' }] },
          { stageIndex: 2, nodes: [{ narrowedState: 'surviving' }] },
        ],
        expandedStageIds: [9],
        viewMode: 'narrowed',
      }),
    ).toEqual({ visibleExpandedCount: 0, allStagesExpanded: false, hasPartialStageFocus: false })

    expect(
      computeStageFocusState({
        stages: [
          { stageIndex: 1, nodes: [{ narrowedState: 'surviving' }] },
          { stageIndex: 2, nodes: [{ narrowedState: 'excluded' }] },
        ],
        expandedStageIds: [2],
        viewMode: 'full',
      }),
    ).toEqual({ visibleExpandedCount: 1, allStagesExpanded: false, hasPartialStageFocus: true })

    expect(
      computeStageFocusState({
        stages: [
          { stageIndex: 1, nodes: [{ narrowedState: 'surviving' }] },
          { stageIndex: 2, nodes: [{ narrowedState: 'excluded' }] },
        ],
        expandedStageIds: [1],
        viewMode: 'narrowed',
      }),
    ).toEqual({ visibleExpandedCount: 1, allStagesExpanded: true, hasPartialStageFocus: false })
  })

  it('splits serial stage chains into left-to-right sub-columns and breaks cycles', () => {
    const serial = computeStageSubColumns([
      { id: 'a', exits: [{ targetId: 'b' }] },
      { id: 'b', exits: [{ targetIds: ['c1', 'c2'] }] },
      { id: 'c1', exits: [] },
      { id: 'c2', exits: [] },
    ])
    expect(serial.map((col) => col.map((n) => n.id))).toEqual([['a'], ['b'], ['c1', 'c2']])

    const parallel = computeStageSubColumns([
      { id: 'p1', exits: [{ targetId: 'outside' }] },
      { id: 'p2', exits: [{ targetId: 'outside' }] },
    ])
    expect(parallel.map((col) => col.map((n) => n.id))).toEqual([['p1', 'p2']])

    const cyclic = computeStageSubColumns([
      { id: 'x', exits: [{ targetId: 'y' }] },
      { id: 'y', exits: [{ targetId: 'x' }] },
    ])
    expect(cyclic.flat()).toHaveLength(2)
  })

  it('isolates internal sub-DAG children while keeping downstream macro nodes visible', () => {
    const nodes = [
      mkNode({ id: 'm1', stage: 1, exits: [{ key: 'A', label: 'next', targetId: 'm2' }] }),
      mkNode({ id: 'm2', parentId: 'm1', stage: 2, exits: [{ key: 'A', label: 'ship', targetId: 'm3' }] }),
      mkNode({
        id: 'sub-a',
        parentId: 'm2',
        isSubNode: true,
        stage: 2,
        exits: [{ key: 'split', label: 'split', targetIds: ['sub-b1', 'sub-b2'] }],
      }),
      mkNode({
        id: 'sub-b1',
        parentId: 'm2',
        isSubNode: true,
        stage: 2,
        exits: [{ key: 'join', label: 'join', targetId: 'sub-c' }],
      }),
      mkNode({
        id: 'sub-b2',
        parentId: 'm2',
        isSubNode: true,
        stage: 2,
        exits: [{ key: 'join', label: 'join', targetId: 'sub-c' }],
      }),
      mkNode({ id: 'sub-c', parentId: 'm2', isSubNode: true, stage: 2, exits: [] }),
      mkNode({ id: 'm3', stage: 3, exits: [] }),
    ]

    const { subDagByParent, subNodeToParent, macroNodes } = buildDynamicSubDagMap(nodes, 'narrowed')
    expect(macroNodes.map((n) => n.id)).toEqual(['m1', 'm2', 'm3'])
    expect(subDagByParent.has('m1')).toBe(false)
    expect(subDagByParent.has('m2')).toBe(true)
    expect(subNodeToParent.get('sub-b1')).toBe('m2')

    const sd = subDagByParent.get('m2')!
    expect(sd.colCount).toBe(3)
    expect(sd.entryNodeIds).toEqual(['sub-a'])
    expect(sd.exitNodeIds).toEqual(['sub-c'])

    const effC = resolveSubChildEffectiveExits(
      nodes.find((n) => n.id === 'sub-c')!,
      sd,
      nodes.find((n) => n.id === 'm2')!,
    )
    expect(effC).toHaveLength(1)
    expect(effC[0].targets).toEqual(['m3'])
    expect(effC[0].synthetic).toBe(true)
  })

  it('preserves unmatched parent exits on partial key overlap and hoists grandchildren', () => {
    const nodes = [
      mkNode({
        id: 'p',
        stage: 1,
        exits: [
          { key: 'A', label: 'Primary', targetId: 't1' },
          { key: 'B', label: 'Retry', targetId: 't2' },
        ],
      }),
      mkNode({
        id: 'c',
        parentId: 'p',
        isSubNode: true,
        stage: 1,
        exits: [{ key: 'A', label: 'Internal A', targetId: 'g' }],
      }),
      mkNode({ id: 'g', parentId: 'c', isSubNode: true, stage: 1, exits: [] }),
      mkNode({ id: 't1', stage: 2 }),
      mkNode({ id: 't2', stage: 2 }),
    ]

    const { subDagByParent, subNodeToParent, macroNodes } = buildDynamicSubDagMap(nodes, 'narrowed')
    expect(macroNodes.map((n) => n.id)).toEqual(['p', 't1', 't2'])
    expect(subNodeToParent.get('g')).toBe('p')
    const effG = resolveSubChildEffectiveExits(nodes[2], subDagByParent.get('p')!, nodes[0])
    expect(effG.map((e) => e.exit.key)).toEqual(['A', 'B'])
    expect(effG[0].targets).toEqual(['t1'])
    expect(effG[1].targets).toEqual(['t2'])
    expect(effG.every((e) => e.synthetic)).toBe(true)
  })

  it('computes intrinsic canvas size without ratcheting or compounding neededRight on collapse', () => {
    const collapsedInitial = computeIntrinsicCanvasSize({
      gridWidth: 1000,
      gridHeight: 400,
      rightMarginNeeded: 26, // same_col edge extending past last column
      bottomMarginNeeded: 18,
      boundsMaxX: 1048,
      boundsMaxY: 440,
    })
    expect(collapsedInitial.neededRight).toBe(12)
    expect(collapsedInitial.neededBottom).toBe(0)
    expect(collapsedInitial.width).toBe(1068) // max(26 + 1000 + 38, ceil(1048 + 20))
    expect(collapsedInitial.height).toBe(460) // max(28 + 400 + 32, ceil(440 + 20))

    // Simulate 5 expand/collapse round trips where expanded stage absorbs the outer edge.
    for (let i = 0; i < 5; i += 1) {
      const expanded = computeIntrinsicCanvasSize({
        gridWidth: 1320,
        gridHeight: 460,
        rightMarginNeeded: 0,
        bottomMarginNeeded: 0,
        boundsMaxX: 1346,
        boundsMaxY: 488,
      })
      expect(expanded.neededRight).toBe(0)
      expect(expanded.width).toBe(1372)

      const collapsed = computeIntrinsicCanvasSize({
        gridWidth: 1000,
        gridHeight: 400,
        rightMarginNeeded: 26,
        bottomMarginNeeded: 18,
        boundsMaxX: 1048,
        boundsMaxY: 440,
      })
      expect(collapsed).toEqual(collapsedInitial)
    }

    // Zero routed bounds still sizes strictly to padded grid content.
    expect(
      computeIntrinsicCanvasSize({
        gridWidth: 236,
        gridHeight: 120,
      }),
    ).toEqual({
      width: 288,
      height: 180,
      neededRight: 0,
      neededBottom: 0,
    })
  })

  it('keeps core DOM-free and enforces 24px breathing gaps & focus-visible rings in flow.css', () => {
    for (const file of ['types.ts', 'routing.ts', 'subdag.ts', 'canvas.ts', 'index.ts']) {
      const src = readFileSync(`src/core/${file}`, 'utf8')
      expect(src).not.toMatch(/\bfrom\s+['"]react['"]|\bwindow\b|\bdocument\b/)
    }

    const css = readFileSync('src/flow/flow.css', 'utf8')
    expect(css).toMatch(/--ac-private-flow-24:\s*calc\(var\(--ac-sys-space-inset\)\s*\*\s*2\)/)
    expect(css).toMatch(/\.ac-Flow-stepCol\s*\{[^}]*gap:\s*(?:24px|var\(--ac-private-flow-24\))/s)
    expect(css).toMatch(/\.ac-Flow-stageSubcol\s*\{[^}]*gap:\s*(?:24px|var\(--ac-private-flow-24\))/s)
    expect(css).toMatch(/\.ac-Flow-stepHeadBtn:focus-visible/)
    expect(css).toMatch(/outline:\s*(?:2px|var\(--ac-private-flow-2\))\s+solid/)
    // Anti-feedback-loop layout invariants.
    expect(css).toMatch(/\.ac-Flow-dagGrid\s*\{[^}]*width:\s*max-content;[^}]*flex:\s*0 0 auto;/s)
    expect(css).toMatch(/\.ac-Flow-zoomSizer\s*\{[^}]*overflow:\s*hidden;/s)
    expect(css).toMatch(/\.ac-Flow-shell\s*\{[^}]*box-sizing:\s*content-box;/s)
    const dagWrapBlock = css.match(/\.ac-Flow-dagWrap\s*\{[^}]*\}/s)?.[0] ?? ''
    expect(dagWrapBlock).toContain('width: max-content;')
    expect(dagWrapBlock).not.toContain('min-width: 100%')
  })
})
