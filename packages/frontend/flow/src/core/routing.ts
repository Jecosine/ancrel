/**
 * Pure, DOM-free lane-assigned rounded orthogonal & smooth Bezier
 * obstacle-avoiding DAG router.
 *
 * Guarantees:
 * - Source anchor strictly at sourceCard.right, exit port center Y.
 * - Target anchor strictly at targetCard.left, staggered evenly by incoming y1 order.
 * - Greedy interval coloring per column gutter with minimum lane spacing >= 9px.
 * - Dynamic gutter expansion: max(60, 24 + L * 10) when concurrent vertical lanes L > 3.
 * - Dedicated outer-right lane for same-column edges (separate from main lanes).
 * - Obstacle-avoiding horizontal row/outer corridors for same-column, skip-column,
 *   and backward edges with zero intersection against any non-endpoint card (+6px margin).
 * - Crisp 8px rounded orthogonal elbows or smooth cubic Bezier curves with tangent stubs.
 */

import type {
  ColumnGapSpec,
  EdgeSemanticState,
  FlowNarrowedState,
  IntraColumnOrderNode,
  JumpPillInfo,
  Point,
  Rect,
  RoutedEdge,
  RoutedEdgeKind,
  RouteOptions,
  RoutingEdgeInput,
  RoutingNodeInput,
  RoutingResult,
  WireStyle,
} from './types.js'

interface IntervalItem {
  id: string
  yMin: number
  yMax: number
}

interface HorizontalReservation {
  xMin: number
  xMax: number
  y: number
}

export const DEFAULT_BASE_GAP = 60
export const DEFAULT_MIN_LANE_SPACING = 10
export const DEFAULT_CORNER_RADIUS = 8
export const DEFAULT_OBSTACLE_MARGIN = 6
export const DEFAULT_GUTTER_PADDING = 10
export const HEADER_SOCKET_OFFSET = 22
export const DEFAULT_COLLAPSIBLE_KINDS: readonly string[] = ['gate', 'checkpoint', 'handoff']

/**
 * Classifies an outgoing edge honestly so unstarted linear nodes and
 * undecided forks never masquerade as decided/completed paths.
 */
export function classifyEdgeSemanticState(params: {
  sourceStatus: string
  sourceNarrowedState: string
  targetNarrowedState: string
  exitCount: number
  exitKey: string
  selectedOutcome: string | null | undefined
}): EdgeSemanticState {
  const {
    sourceStatus,
    sourceNarrowedState,
    targetNarrowedState,
    exitCount,
    exitKey,
    selectedOutcome,
  } = params
  if (sourceNarrowedState !== 'surviving' || targetNarrowedState !== 'surviving') {
    return 'excluded'
  }
  if (exitCount <= 1) {
    return sourceStatus === 'done' ? 'decided' : 'planned'
  }
  if (selectedOutcome !== null && selectedOutcome !== undefined) {
    return selectedOutcome === exitKey ? 'decided' : 'excluded'
  }
  return 'unselected'
}

/**
 * Returns true if the given node kind supports compact collapsible summary cards.
 */
export function isCollapsibleGateKind(
  kind?: string | null,
  collapsibleKinds: readonly string[] = DEFAULT_COLLAPSIBLE_KINDS,
): boolean {
  if (!kind) return false
  return collapsibleKinds.includes(kind)
}

export function getExitTargetIds(ex: { targetId?: string; targetIds?: string[] }): string[] {
  const out: string[] = []
  if (Array.isArray(ex.targetIds)) {
    for (const id of ex.targetIds) {
      if (typeof id === 'string' && id.trim() && !out.includes(id.trim())) {
        out.push(id.trim())
      }
    }
  }
  if (typeof ex.targetId === 'string' && ex.targetId.trim()) {
    const id = ex.targetId.trim()
    if (!out.includes(id)) out.unshift(id)
  }
  return out
}

/**
 * Deterministic DAG topological sort (Kahn with depth layering) over intra-column edges
 * so upstream nodes strictly precede downstream nodes top-to-bottom within a stage column.
 * Breaks ties by lane order, optional parent barycenter, original index, and id.
 * Gracefully breaks any unexpected intra-column cycle without throwing or dropping nodes.
 */
export function sortNodesInColumnTopologically<T extends IntraColumnOrderNode>(
  stepNodes: T[],
  laneOrder?: Map<string, number>,
  parentBarycenter?: Map<string, number>,
): T[] {
  if (stepNodes.length <= 1) return [...stepNodes]

  const byId = new Map<string, { node: T; origIdx: number }>()
  stepNodes.forEach((node, origIdx) => {
    byId.set(node.id, { node, origIdx })
  })

  const adj = new Map<string, Set<string>>()
  const indegree = new Map<string, number>()
  const depth = new Map<string, number>()

  for (const n of stepNodes) {
    adj.set(n.id, new Set())
    indegree.set(n.id, 0)
    depth.set(n.id, 0)
  }

  for (const n of stepNodes) {
    const outSet = adj.get(n.id)!
    for (const ex of n.exits) {
      for (const tid of getExitTargetIds(ex)) {
        if (tid === n.id || !byId.has(tid)) continue
        if (!outSet.has(tid)) {
          outSet.add(tid)
          indegree.set(tid, (indegree.get(tid) ?? 0) + 1)
        }
      }
    }
  }

  const compareTie = (aId: string, bId: string): number => {
    const a = byId.get(aId)!
    const b = byId.get(bId)!
    const lA = laneOrder?.get(a.node.lane ?? '') ?? 99
    const lB = laneOrder?.get(b.node.lane ?? '') ?? 99
    if (lA !== lB) return lA - lB

    const pA = parentBarycenter?.get(aId)
    const pB = parentBarycenter?.get(bId)
    if (pA !== undefined && pB !== undefined && Math.abs(pA - pB) > 1e-6) {
      return pA - pB
    }

    if (a.origIdx !== b.origIdx) return a.origIdx - b.origIdx
    return aId.localeCompare(bId)
  }

  const remaining = new Set<string>(stepNodes.map((n) => n.id))
  const ready: string[] = []
  for (const id of remaining) {
    if ((indegree.get(id) ?? 0) === 0) ready.push(id)
  }

  const ordered: T[] = []

  const emitNode = (id: string) => {
    remaining.delete(id)
    ordered.push(byId.get(id)!.node)
    const curDepth = depth.get(id) ?? 0
    for (const nxt of adj.get(id) ?? []) {
      if (!remaining.has(nxt)) continue
      depth.set(nxt, Math.max(depth.get(nxt) ?? 0, curDepth + 1))
      const nextDeg = Math.max(0, (indegree.get(nxt) ?? 0) - 1)
      indegree.set(nxt, nextDeg)
      if (nextDeg === 0 && !ready.includes(nxt)) {
        ready.push(nxt)
      }
    }
  }

  while (remaining.size > 0) {
    if (ready.length > 0) {
      ready.sort((a, b) => {
        const dA = depth.get(a) ?? 0
        const dB = depth.get(b) ?? 0
        if (dA !== dB) return dA - dB
        return compareTie(a, b)
      })
      const picked = ready.shift()!
      if (!remaining.has(picked)) continue
      emitNode(picked)
    } else {
      const fallback = Array.from(remaining).sort((a, b) => {
        const degA = indegree.get(a) ?? 0
        const degB = indegree.get(b) ?? 0
        if (degA !== degB) return degA - degB
        return compareTie(a, b)
      })[0]
      emitNode(fallback)
    }
  }

  return ordered
}

export function clamp(value: number, min: number, max: number): number {
  if (min > max) return (min + max) * 0.5
  return Math.max(min, Math.min(max, value))
}

export function inflateRect(rect: Rect, margin: number): Rect {
  return {
    left: rect.left - margin,
    top: rect.top - margin,
    right: rect.right + margin,
    bottom: rect.bottom + margin,
    width: rect.width + margin * 2,
    height: rect.height + margin * 2,
  }
}

/**
 * Exact axis-aligned segment vs inflated rectangle intersection test.
 * Returns true if the segment enters the interior or touches the boundary of the inflated rect.
 */
export function segmentIntersectsRect(
  p1: Point,
  p2: Point,
  rect: Rect,
  margin = DEFAULT_OBSTACLE_MARGIN,
): boolean {
  const r = inflateRect(rect, margin)
  const eps = 1e-4
  const xMin = Math.min(p1.x, p2.x)
  const xMax = Math.max(p1.x, p2.x)
  const yMin = Math.min(p1.y, p2.y)
  const yMax = Math.max(p1.y, p2.y)

  if (Math.abs(p1.y - p2.y) <= eps) {
    const y = (p1.y + p2.y) * 0.5
    if (y <= r.top + eps || y >= r.bottom - eps) return false
    return xMax > r.left + eps && xMin < r.right - eps
  }

  if (Math.abs(p1.x - p2.x) <= eps) {
    const x = (p1.x + p2.x) * 0.5
    if (x <= r.left + eps || x >= r.right - eps) return false
    return yMax > r.top + eps && yMin < r.bottom - eps
  }

  return xMax > r.left + eps && xMin < r.right - eps && yMax > r.top + eps && yMin < r.bottom - eps
}

/**
 * Checks whether an orthogonal polyline intersects a given rectangle (+margin).
 */
export function polylineIntersectsRect(
  points: Point[],
  rect: Rect,
  margin = DEFAULT_OBSTACLE_MARGIN,
): boolean {
  for (let i = 0; i < points.length - 1; i += 1) {
    if (segmentIntersectsRect(points[i], points[i + 1], rect, margin)) return true
  }
  return false
}

/**
 * Greedy interval coloring for concurrent vertical segments inside a single gutter.
 * Intervals separated by less than `padding` are treated as overlapping and placed on separate lanes.
 */
export function greedyIntervalColoring(
  items: IntervalItem[],
  padding = 4,
): { laneById: Map<string, number>; laneCount: number } {
  const sorted = [...items].sort((a, b) => {
    if (a.yMin !== b.yMin) return a.yMin - b.yMin
    if (a.yMax !== b.yMax) return a.yMax - b.yMax
    return a.id.localeCompare(b.id)
  })

  const laneEnds: number[] = []
  const laneById = new Map<string, number>()

  for (const item of sorted) {
    let assigned = -1
    for (let l = 0; l < laneEnds.length; l += 1) {
      if (laneEnds[l] + padding < item.yMin) {
        assigned = l
        laneEnds[l] = item.yMax
        break
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length
      laneEnds.push(item.yMax)
    }
    laneById.set(item.id, assigned)
  }

  return { laneById, laneCount: laneEnds.length }
}

/**
 * Deduplicates consecutive identical points and removes redundant collinear intermediate vertices.
 */
export function simplifyOrthogonalPoints(raw: Point[]): Point[] {
  const eps = 0.25
  const dedup: Point[] = []
  for (const p of raw) {
    const prev = dedup[dedup.length - 1]
    if (!prev || Math.abs(prev.x - p.x) > eps || Math.abs(prev.y - p.y) > eps) {
      dedup.push({ x: p.x, y: p.y })
    }
  }
  if (dedup.length <= 2) return dedup

  const out: Point[] = [dedup[0]]
  for (let i = 1; i < dedup.length - 1; i += 1) {
    const a = out[out.length - 1]
    const b = dedup[i]
    const c = dedup[i + 1]
    const collinearX = Math.abs(a.x - b.x) <= eps && Math.abs(b.x - c.x) <= eps
    const collinearY = Math.abs(a.y - b.y) <= eps && Math.abs(b.y - c.y) <= eps
    if (!collinearX && !collinearY) {
      out.push(b)
    }
  }
  out.push(dedup[dedup.length - 1])
  return out
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Builds an SVG path string with crisp rounded orthogonal corners (radius defaults to 8px).
 */
export function buildRoundedOrthogonalPath(
  rawPoints: Point[],
  radius = DEFAULT_CORNER_RADIUS,
): string {
  const pts = simplifyOrthogonalPoints(rawPoints)
  if (pts.length === 0) return ''
  if (pts.length === 1) return `M ${round2(pts[0].x)} ${round2(pts[0].y)}`

  const parts: string[] = [`M ${round2(pts[0].x)} ${round2(pts[0].y)}`]
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1]
    const p1 = pts[i]
    const p2 = pts[i + 1]

    const dx1 = p1.x - p0.x
    const dy1 = p1.y - p0.y
    const len1 = Math.hypot(dx1, dy1)
    const dx2 = p2.x - p1.x
    const dy2 = p2.y - p1.y
    const len2 = Math.hypot(dx2, dy2)

    const r = Math.min(radius, len1 * 0.5, len2 * 0.5)
    if (r <= 0.5 || len1 <= 0.5 || len2 <= 0.5) {
      parts.push(`L ${round2(p1.x)} ${round2(p1.y)}`)
      continue
    }

    const sx = p1.x - (dx1 / len1) * r
    const sy = p1.y - (dy1 / len1) * r
    const ex = p1.x + (dx2 / len2) * r
    const ey = p1.y + (dy2 / len2) * r

    parts.push(`L ${round2(sx)} ${round2(sy)} Q ${round2(p1.x)} ${round2(p1.y)} ${round2(ex)} ${round2(ey)}`)
  }

  const last = pts[pts.length - 1]
  parts.push(`L ${round2(last.x)} ${round2(last.y)}`)
  return parts.join(' ')
}

/**
 * Builds a smooth cubic Bezier curve path with real horizontal exit and landing tangent stubs
 * so every curve departs and arrives flat into its 8px port socket. Non-adjacent edges sweep
 * through a strictly flat horizontal corridor (`y = corridorY`) so wires never bow into headers.
 */
export function buildSmoothBezierPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  kind: RoutedEdgeKind,
  corridorY?: number,
  outX?: number,
  inX?: number,
): string {
  if (kind === 'adjacent') {
    const span = Math.max(0, x2 - x1)
    const stub = span >= 32 ? clamp(span * 0.26, 12, 18) : Math.max(0, span * 0.3)
    const sx = x1 + stub
    const ex = x2 - stub
    const cpDx = Math.max(18, (ex - sx) * 0.58)
    return [
      `M ${round2(x1)} ${round2(y1)}`,
      `L ${round2(sx)} ${round2(y1)}`,
      `C ${round2(sx + cpDx)} ${round2(y1)}, ${round2(ex - cpDx)} ${round2(y2)}, ${round2(ex)} ${round2(y2)}`,
      `L ${round2(x2)} ${round2(y2)}`,
    ].join(' ')
  }

  const cy = corridorY ?? (y1 + y2) * 0.5
  const ox = outX ?? x1 + 28
  const ix = inX ?? x2 - 28
  const dir = ox <= ix ? 1 : -1
  const dy1 = cy - y1
  const dy2 = y2 - cy
  const s1 = dy1 === 0 ? 0 : Math.sign(dy1)
  const s2 = dy2 === 0 ? 0 : Math.sign(dy2)
  const horizSpan = Math.abs(ix - ox)

  const outSpan = Math.max(0, ox - x1)
  const inSpan = Math.max(0, x2 - ix)
  const stubOut = outSpan >= 12 ? clamp(outSpan * 0.45, 12, 18) : outSpan * 0.5
  const stubIn = inSpan >= 12 ? clamp(inSpan * 0.45, 12, 18) : inSpan * 0.5
  const sx = x1 + stubOut
  const ex = x2 - stubIn

  const rOutY = Math.min(16, Math.abs(dy1) * 0.5)
  const r1 = Math.min(16, Math.abs(dy1) * 0.5, horizSpan * 0.45)
  const r2 = Math.min(16, Math.abs(dy2) * 0.5, horizSpan * 0.45)
  const rInY = Math.min(16, Math.abs(dy2) * 0.5)

  return [
    `M ${round2(x1)} ${round2(y1)}`,
    `L ${round2(sx)} ${round2(y1)}`,
    `C ${round2(ox)} ${round2(y1)}, ${round2(ox)} ${round2(y1 + s1 * rOutY * 0.25)}, ${round2(ox)} ${round2(y1 + s1 * rOutY)}`,
    `L ${round2(ox)} ${round2(cy - s1 * r1)}`,
    `C ${round2(ox)} ${round2(cy)}, ${round2(ox + dir * r1 * 0.25)} ${round2(cy)}, ${round2(ox + dir * r1)} ${round2(cy)}`,
    `L ${round2(ix - dir * r2)} ${round2(cy)}`,
    `C ${round2(ix)} ${round2(cy)}, ${round2(ix)} ${round2(cy + s2 * r2 * 0.25)}, ${round2(ix)} ${round2(cy + s2 * r2)}`,
    `L ${round2(ix)} ${round2(y2 - s2 * rInY)}`,
    `C ${round2(ix)} ${round2(y2)}, ${round2(ix)} ${round2(y2)}, ${round2(ex)} ${round2(y2)}`,
    `L ${round2(x2)} ${round2(y2)}`,
  ].join(' ')
}

/**
 * Predictable, deterministic input socket cluster on card.left anchored at the
 * card header band (top + 22px), tightly spaced at ~10px pitch.
 */
export function assignStaggeredInPorts(
  edges: RoutingEdgeInput[],
  nodesById: Map<string, RoutingNodeInput>,
): Map<string, number> {
  const byTarget = new Map<string, RoutingEdgeInput[]>()
  for (const e of edges) {
    const arr = byTarget.get(e.targetId) ?? []
    arr.push(e)
    byTarget.set(e.targetId, arr)
  }

  const result = new Map<string, number>()
  for (const [targetId, incoming] of byTarget.entries()) {
    const targetNode = nodesById.get(targetId)
    if (!targetNode) continue
    const { top, bottom, height } = targetNode.rect
    const pad = height < 44 ? Math.max(4, height * 0.14) : 14
    const safeTop = top + pad
    const safeBottom = bottom - pad
    const headerAnchor = clamp(top + HEADER_SOCKET_OFFSET, safeTop, safeBottom)

    if (incoming.length === 1) {
      result.set(incoming[0].id, headerAnchor)
      continue
    }

    const sorted = [...incoming].sort((a, b) => {
      if (a.portY !== b.portY) return a.portY - b.portY
      if (a.sourceCol !== b.sourceCol) return a.sourceCol - b.sourceCol
      if (a.sourceId !== b.sourceId) return a.sourceId.localeCompare(b.sourceId)
      return a.exitKey.localeCompare(b.exitKey)
    })

    const available = Math.max(0, safeBottom - safeTop)
    const desiredStep = 10
    const minStep = 9
    const maxFittingStep = available / Math.max(1, sorted.length - 1)
    const step = maxFittingStep >= minStep ? Math.min(desiredStep, maxFittingStep) : maxFittingStep
    const totalSpan = step * (sorted.length - 1)

    let startY = headerAnchor - Math.min(8, totalSpan * 0.2)
    if (startY < safeTop) startY = safeTop
    if (startY + totalSpan > safeBottom) startY = Math.max(safeTop, safeBottom - totalSpan)

    for (let i = 0; i < sorted.length; i += 1) {
      result.set(sorted[i].id, clamp(startY + i * step, safeTop, safeBottom))
    }
  }

  return result
}

function classifyEdge(sourceCol: number, targetCol: number): RoutedEdgeKind {
  if (targetCol === sourceCol) return 'same_col'
  if (targetCol === sourceCol + 1) return 'adjacent'
  if (targetCol > sourceCol + 1) return 'skip'
  return 'backward'
}

function isHorizontalClear(
  y: number,
  xMin: number,
  xMax: number,
  obstacles: Rect[],
  reservations: HorizontalReservation[],
  margin: number,
  minSpacing: number,
): boolean {
  const p1 = { x: xMin, y }
  const p2 = { x: xMax, y }
  for (const obs of obstacles) {
    if (segmentIntersectsRect(p1, p2, obs, margin)) return false
  }
  for (const res of reservations) {
    const overlapX = Math.max(xMin, res.xMin) <= Math.min(xMax, res.xMax) + 4
    if (overlapX && Math.abs(res.y - y) < minSpacing - 0.1) return false
  }
  return true
}

function findSafeHorizontalCorridor(
  xMin: number,
  xMax: number,
  preferredY: number,
  obstacles: Rect[],
  reservations: HorizontalReservation[],
  canvasTop: number,
  canvasBottom: number,
  margin: number,
  minSpacing: number,
  rowCorridorHints: number[],
  topCorridorCeilingY?: number,
): number {
  const relevant = obstacles.filter((o) => o.right + margin >= xMin && o.left - margin <= xMax)

  const blocked = relevant
    .map((o) => ({ top: o.top - margin - 2, bottom: o.bottom + margin + 2 }))
    .sort((a, b) => a.top - b.top)
  const merged: Array<{ top: number; bottom: number }> = []
  for (const b of blocked) {
    const last = merged[merged.length - 1]
    if (!last || b.top > last.bottom) merged.push({ ...b })
    else last.bottom = Math.max(last.bottom, b.bottom)
  }

  const candidates: number[] = []

  for (const hint of rowCorridorHints) {
    candidates.push(hint)
    for (let k = 1; k <= 4; k += 1) {
      candidates.push(hint - k * minSpacing)
      candidates.push(hint + k * minSpacing)
    }
  }

  for (let i = 0; i < merged.length - 1; i += 1) {
    const gapTop = merged[i].bottom
    const gapBottom = merged[i + 1].top
    const gapH = gapBottom - gapTop
    if (gapH >= 2) {
      const mid = (gapTop + gapBottom) * 0.5
      candidates.push(mid)
      const count = Math.floor(gapH / minSpacing)
      for (let k = 1; k <= Math.min(count, 4); k += 1) {
        candidates.push(mid - k * minSpacing * 0.5)
        candidates.push(mid + k * minSpacing * 0.5)
      }
    }
  }

  if (topCorridorCeilingY === undefined || preferredY >= canvasTop || preferredY <= topCorridorCeilingY) {
    candidates.push(preferredY)
  }

  const rawTopBase = (merged.length > 0 ? Math.min(canvasTop, merged[0].top) : canvasTop) - 10
  const topBase = topCorridorCeilingY !== undefined ? Math.min(topCorridorCeilingY, rawTopBase) : rawTopBase
  const bottomBase =
    (merged.length > 0 ? Math.max(canvasBottom, merged[merged.length - 1].bottom) : canvasBottom) + 10
  for (let k = 0; k < 30; k += 1) {
    candidates.push(topBase - k * minSpacing)
    candidates.push(bottomBase + k * minSpacing)
  }

  let bestY: number | null = null
  let bestScore = Number.POSITIVE_INFINITY
  for (const y of candidates) {
    if (topCorridorCeilingY !== undefined && y > topCorridorCeilingY && y < canvasTop) continue
    if (!isHorizontalClear(y, xMin, xMax, obstacles, reservations, margin, minSpacing)) continue
    const isOuter = y < canvasTop - 2 || y > canvasBottom + 2
    const dist = Math.abs(y - preferredY) + (isOuter ? 24 : 0)
    if (dist < bestScore) {
      bestScore = dist
      bestY = y
    }
  }

  if (bestY !== null) return bestY

  let fallbackY = bottomBase + 20 * minSpacing
  while (!isHorizontalClear(fallbackY, xMin, xMax, obstacles, reservations, margin, minSpacing)) {
    fallbackY += minSpacing
  }
  return fallbackY
}

/**
 * Computes required column gap width for a given number of concurrent vertical lanes L.
 * Base 60px, expanding to max(60, 24 + L * 10) when L > 3 or same-column lanes exist.
 */
export function requiredGapForLanes(
  concurrentLanes: number,
  sameColLanes = 0,
  baseGap = DEFAULT_BASE_GAP,
  minLaneSpacing = DEFAULT_MIN_LANE_SPACING,
): number {
  if (concurrentLanes <= 3 && sameColLanes === 0) return baseGap
  const extraSep = sameColLanes > 0 && concurrentLanes > sameColLanes ? 6 : 0
  const formula = 24 + concurrentLanes * minLaneSpacing + extraSep
  return Math.max(baseGap, formula)
}

/**
 * Main pure routing function.
 * Routes all edges with zero dropped edges, staggered in-ports, greedy interval-colored
 * vertical lanes (>= minLaneSpacing), dedicated outer-right lane for same-column edges,
 * obstacle-avoiding horizontal corridors, and dynamic gutter expansion metadata.
 */
export function routeEdges(
  nodes: RoutingNodeInput[],
  rawEdges: RoutingEdgeInput[],
  options: RouteOptions = {},
): RoutingResult {
  const baseGap = options.baseGap ?? DEFAULT_BASE_GAP
  const minLaneSpacing = Math.max(9, options.minLaneSpacing ?? DEFAULT_MIN_LANE_SPACING)
  const cornerRadius = options.cornerRadius ?? DEFAULT_CORNER_RADIUS
  const margin = options.obstacleMargin ?? DEFAULT_OBSTACLE_MARGIN
  const gutterPad = options.gutterPadding ?? DEFAULT_GUTTER_PADDING
  const wireStyle: WireStyle = options.wireStyle ?? 'orthogonal'
  const rowCorridorHints = options.rowCorridorHints ?? []
  const topCorridorCeilingY = options.topCorridorCeilingY
  const extraFrameObstacles = options.extraFrameObstacles ?? []

  const nodesById = new Map<string, RoutingNodeInput>()
  for (const n of nodes) nodesById.set(n.id, n)

  const edges = rawEdges.filter((e) => nodesById.has(e.sourceId) && nodesById.has(e.targetId))

  if (nodes.length === 0 || edges.length === 0) {
    return {
      edges: [],
      columnGaps: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      leftMarginNeeded: 0,
      rightMarginNeeded: 0,
      topMarginNeeded: 0,
      bottomMarginNeeded: 0,
    }
  }

  const maxColIndex = Math.max(
    options.columnCount ? options.columnCount - 1 : 0,
    ...nodes.map((n) => n.colIndex),
  )
  const colLeft = new Map<number, number>()
  const colRight = new Map<number, number>()
  let canvasTop = Number.POSITIVE_INFINITY
  let canvasBottom = Number.NEGATIVE_INFINITY
  for (const n of nodes) {
    const prevL = colLeft.get(n.colIndex)
    const prevR = colRight.get(n.colIndex)
    colLeft.set(n.colIndex, prevL === undefined ? n.rect.left : Math.min(prevL, n.rect.left))
    colRight.set(n.colIndex, prevR === undefined ? n.rect.right : Math.max(prevR, n.rect.right))
    canvasTop = Math.min(canvasTop, n.rect.top)
    canvasBottom = Math.max(canvasBottom, n.rect.bottom)
  }

  const allCardRects = nodes.map((n) => n.rect)
  const targetPortYs = assignStaggeredInPorts(edges, nodesById)

  interface WorkingEdge {
    input: RoutingEdgeInput
    src: RoutingNodeInput
    dst: RoutingNodeInput
    kind: RoutedEdgeKind
    x1: number
    y1: number
    x2: number
    y2: number
    corridorY?: number
  }

  const working: WorkingEdge[] = edges.map((input) => {
    const src = nodesById.get(input.sourceId)!
    const dst = nodesById.get(input.targetId)!
    const kind = classifyEdge(input.sourceCol, input.targetCol)
    const x1 = src.rect.right
    const y1 = clamp(input.portY, src.rect.top + 8, src.rect.bottom - 8)
    const x2 = dst.rect.left
    const y2 =
      targetPortYs.get(input.id) ??
      clamp(dst.rect.top + dst.rect.height * 0.38, dst.rect.top + 8, dst.rect.bottom - 8)
    return { input, src, dst, kind, x1, y1, x2, y2 }
  })

  const horizontalReservations: HorizontalReservation[] = []
  const nonAdjacent = working
    .filter((w) => w.kind !== 'adjacent')
    .sort((a, b) => {
      const spanA = Math.abs(a.input.targetCol - a.input.sourceCol)
      const spanB = Math.abs(b.input.targetCol - b.input.sourceCol)
      if (spanA !== spanB) return spanA - spanB
      return a.y1 - b.y1
    })

  for (const w of nonAdjacent) {
    const srcColR = colRight.get(w.input.sourceCol) ?? w.x1
    const dstColL = colLeft.get(w.input.targetCol) ?? w.x2
    const approxExitX = srcColR + gutterPad + 4
    const approxEntryX = dstColL - gutterPad - 4
    const xMin = Math.min(approxExitX, approxEntryX)
    const xMax = Math.max(approxExitX, approxEntryX)

    const blockingFrames =
      extraFrameObstacles.length === 0
        ? []
        : extraFrameObstacles.filter(
            (f) => !f.memberIds.has(w.input.sourceId) && !f.memberIds.has(w.input.targetId),
          )
    const obstaclesForEdge =
      blockingFrames.length === 0
        ? allCardRects
        : [...allCardRects, ...blockingFrames.map((f) => f.rect)]
    const rawPreferredY = w.kind === 'same_col' ? (w.y1 + w.y2) * 0.5 : Math.min(w.y1, w.y2) - 18
    const outVerticalBlocked = blockingFrames.some(
      (f) =>
        xMin >= f.rect.left - margin &&
        xMin <= f.rect.right + margin &&
        Math.min(w.y1, rawPreferredY) < f.rect.bottom &&
        Math.max(w.y1, rawPreferredY) > f.rect.top,
    )
    const preferredY = outVerticalBlocked ? w.y1 : rawPreferredY
    const corridorY = findSafeHorizontalCorridor(
      xMin,
      xMax,
      preferredY,
      obstaclesForEdge,
      horizontalReservations,
      canvasTop,
      canvasBottom,
      margin,
      minLaneSpacing,
      rowCorridorHints,
      topCorridorCeilingY,
    )
    w.corridorY = corridorY
    horizontalReservations.push({ xMin, xMax, y: corridorY })
  }

  const sameColIntervals = new Map<number, IntervalItem[]>()
  const mainIntervals = new Map<number, IntervalItem[]>()

  const pushInterval = (
    map: Map<number, IntervalItem[]>,
    gutter: number,
    id: string,
    a: number,
    b: number,
  ) => {
    const list = map.get(gutter) ?? []
    list.push({ id, yMin: Math.min(a, b), yMax: Math.max(a, b) })
    map.set(gutter, list)
  }

  for (const w of working) {
    if (w.kind === 'adjacent') {
      const trunkKey = `trunk:${w.input.sourceId}:${w.input.exitKey}:${w.input.sourceCol}`
      const list = mainIntervals.get(w.input.sourceCol) ?? []
      const existing = list.find((it) => it.id === trunkKey)
      const yMin = Math.min(w.y1, w.y2)
      const yMax = Math.max(w.y1, w.y2)
      if (existing) {
        existing.yMin = Math.min(existing.yMin, yMin)
        existing.yMax = Math.max(existing.yMax, yMax)
      } else {
        list.push({ id: trunkKey, yMin, yMax })
        mainIntervals.set(w.input.sourceCol, list)
      }
    } else if (w.kind === 'same_col') {
      const cy = w.corridorY ?? w.y1
      pushInterval(sameColIntervals, w.input.sourceCol, `${w.input.id}:out`, w.y1, cy)
      pushInterval(mainIntervals, w.input.sourceCol - 1, `${w.input.id}:in`, cy, w.y2)
    } else {
      const cy = w.corridorY ?? w.y1
      pushInterval(mainIntervals, w.input.sourceCol, `${w.input.id}:out`, w.y1, cy)
      pushInterval(mainIntervals, w.input.targetCol - 1, `${w.input.id}:in`, cy, w.y2)
    }
  }

  const sameColColors = new Map<number, { laneById: Map<string, number>; laneCount: number }>()
  const mainColors = new Map<number, { laneById: Map<string, number>; laneCount: number }>()

  const gutterKeys = new Set<number>([...sameColIntervals.keys(), ...mainIntervals.keys()])
  for (let c = 0; c < maxColIndex; c += 1) gutterKeys.add(c)

  for (const g of gutterKeys) {
    const sc = sameColIntervals.get(g) ?? []
    const mn = mainIntervals.get(g) ?? []
    sameColColors.set(g, greedyIntervalColoring(sc, 4))
    mainColors.set(g, greedyIntervalColoring(mn, 4))
  }

  const columnGaps: ColumnGapSpec[] = []
  for (let c = 0; c < maxColIndex; c += 1) {
    const scCount = sameColColors.get(c)?.laneCount ?? 0
    const mnCount = mainColors.get(c)?.laneCount ?? 0
    const total = scCount + mnCount
    const gapPx = requiredGapForLanes(total, scCount, baseGap, minLaneSpacing)
    columnGaps.push({
      colIndex: c,
      concurrentLanes: total,
      sameColLanes: scCount,
      mainLanes: mnCount,
      gapPx,
    })
  }

  const gutterLaneX = (gutter: number, isSameColBand: boolean, laneIdx: number): number => {
    const scCount = sameColColors.get(gutter)?.laneCount ?? 0
    const outerSideClearance = Math.max(gutterPad, 14)

    if (gutter < 0) {
      const c0Left = colLeft.get(0) ?? 0
      return c0Left - outerSideClearance - laneIdx * minLaneSpacing
    }

    const gLeft = colRight.get(gutter) ?? 0
    const nextLeft = colLeft.get(gutter + 1)

    if (nextLeft === undefined) {
      const base = gLeft + outerSideClearance
      if (isSameColBand) return base + laneIdx * minLaneSpacing
      return base + (scCount > 0 ? scCount * minLaneSpacing + 6 : 0) + laneIdx * minLaneSpacing
    }

    const mnCount = mainColors.get(gutter)?.laneCount ?? 0
    const avail = Math.max(0, nextLeft - gLeft)
    const total = scCount + mnCount
    const extraSep = scCount > 0 && mnCount > 0 ? 6 : 0
    const neededSpan = Math.max(0, (total - 1) * minLaneSpacing + extraSep)
    const usableStart = gLeft + Math.max(margin + 2, (avail - neededSpan) * 0.5)

    if (isSameColBand) {
      return usableStart + laneIdx * minLaneSpacing
    }
    const mainOffset = scCount > 0 ? scCount * minLaneSpacing + extraSep : 0
    return usableStart + mainOffset + laneIdx * minLaneSpacing
  }

  let minX = 0
  let minY = 0
  let maxX = 0
  let maxY = 0
  for (const r of allCardRects) {
    minX = Math.min(minX, r.left)
    minY = Math.min(minY, r.top)
    maxX = Math.max(maxX, r.right)
    maxY = Math.max(maxY, r.bottom)
  }

  const routed: RoutedEdge[] = []
  let leftMarginNeeded = 0
  let rightMarginNeeded = 0
  let topMarginNeeded = 0
  let bottomMarginNeeded = 0
  const col0Left = colLeft.get(0) ?? 0
  const lastColRight = colRight.get(maxColIndex) ?? 0

  for (const w of working) {
    let points: Point[]
    let lane = 0

    if (w.kind === 'adjacent') {
      const trunkKey = `trunk:${w.input.sourceId}:${w.input.exitKey}:${w.input.sourceCol}`
      lane = mainColors.get(w.input.sourceCol)?.laneById.get(trunkKey) ?? 0
      const lx = gutterLaneX(w.input.sourceCol, false, lane)
      points = [
        { x: w.x1, y: w.y1 },
        { x: lx, y: w.y1 },
        { x: lx, y: w.y2 },
        { x: w.x2, y: w.y2 },
      ]
    } else if (w.kind === 'same_col') {
      const cy = w.corridorY ?? w.y1
      const outLane = sameColColors.get(w.input.sourceCol)?.laneById.get(`${w.input.id}:out`) ?? 0
      const inLane = mainColors.get(w.input.sourceCol - 1)?.laneById.get(`${w.input.id}:in`) ?? 0
      lane = outLane
      const outX = gutterLaneX(w.input.sourceCol, true, outLane)
      const inX = gutterLaneX(w.input.sourceCol - 1, false, inLane)
      points = [
        { x: w.x1, y: w.y1 },
        { x: outX, y: w.y1 },
        { x: outX, y: cy },
        { x: inX, y: cy },
        { x: inX, y: w.y2 },
        { x: w.x2, y: w.y2 },
      ]
    } else {
      const cy = w.corridorY ?? w.y1
      const outLane = mainColors.get(w.input.sourceCol)?.laneById.get(`${w.input.id}:out`) ?? 0
      const inLane = mainColors.get(w.input.targetCol - 1)?.laneById.get(`${w.input.id}:in`) ?? 0
      lane = outLane
      const outX = gutterLaneX(w.input.sourceCol, false, outLane)
      const inX = gutterLaneX(w.input.targetCol - 1, false, inLane)
      points = [
        { x: w.x1, y: w.y1 },
        { x: outX, y: w.y1 },
        { x: outX, y: cy },
        { x: inX, y: cy },
        { x: inX, y: w.y2 },
        { x: w.x2, y: w.y2 },
      ]
    }

    const simplified = simplifyOrthogonalPoints(points)
    for (const pt of simplified) {
      minX = Math.min(minX, pt.x - 8)
      minY = Math.min(minY, pt.y - 8)
      maxX = Math.max(maxX, pt.x + 8)
      maxY = Math.max(maxY, pt.y + 8)
      if (pt.x < col0Left) leftMarginNeeded = Math.max(leftMarginNeeded, col0Left - pt.x + 12)
      if (pt.x > lastColRight) rightMarginNeeded = Math.max(rightMarginNeeded, pt.x - lastColRight + 12)
      if (pt.y < canvasTop) topMarginNeeded = Math.max(topMarginNeeded, canvasTop - pt.y + 12)
      if (pt.y > canvasBottom) bottomMarginNeeded = Math.max(bottomMarginNeeded, pt.y - canvasBottom + 12)
    }

    const d =
      wireStyle === 'bezier'
        ? buildSmoothBezierPath(
            w.x1,
            w.y1,
            w.x2,
            w.y2,
            w.kind,
            w.corridorY,
            simplified.length >= 2 ? simplified[1].x : undefined,
            simplified.length >= 2 ? simplified[simplified.length - 2].x : undefined,
          )
        : buildRoundedOrthogonalPath(simplified, cornerRadius)

    routed.push({
      key: w.input.id,
      sourceId: w.input.sourceId,
      exitKey: w.input.exitKey,
      targetId: w.input.targetId,
      sourceLane: w.input.sourceLane,
      targetLane: w.input.targetLane,
      crossLane: w.input.crossLane,
      kind: w.kind,
      wireStyle,
      active: w.input.active,
      semanticState: w.input.semanticState ?? (w.input.active ? 'decided' : 'unselected'),
      lane,
      points: simplified,
      d,
      x1: w.x1,
      y1: w.y1,
      x2: w.x2,
      y2: w.y2,
      targetPortY: w.y2,
    })
  }

  return {
    edges: routed,
    columnGaps,
    bounds: { minX, minY, maxX, maxY },
    leftMarginNeeded: Math.ceil(leftMarginNeeded),
    rightMarginNeeded: Math.ceil(rightMarginNeeded),
    topMarginNeeded: Math.ceil(topMarginNeeded),
    bottomMarginNeeded: Math.ceil(bottomMarginNeeded),
  }
}

/**
 * Measures the minimum center-to-center horizontal distance between any two overlapping
 * vertical segments in the routed edge set.
 */
export function measureMinVerticalLaneSpacing(routedEdges: RoutedEdge[]): number {
  const segs: Array<{ x: number; yMin: number; yMax: number; edgeKey: string; trunkId: string }> = []
  for (const e of routedEdges) {
    const trunkId = `${e.sourceId}:${e.exitKey}:${e.kind}`
    for (let i = 0; i < e.points.length - 1; i += 1) {
      const a = e.points[i]
      const b = e.points[i + 1]
      if (Math.abs(a.x - b.x) <= 0.5 && Math.abs(b.y - a.y) > 1) {
        segs.push({
          x: (a.x + b.x) * 0.5,
          yMin: Math.min(a.y, b.y),
          yMax: Math.max(a.y, b.y),
          edgeKey: e.key,
          trunkId,
        })
      }
    }
  }
  let minSpacing = Number.POSITIVE_INFINITY
  for (let i = 0; i < segs.length; i += 1) {
    for (let j = i + 1; j < segs.length; j += 1) {
      if (segs[i].edgeKey === segs[j].edgeKey) continue
      if (segs[i].trunkId === segs[j].trunkId && Math.abs(segs[i].x - segs[j].x) < 0.5) continue
      const dx = Math.abs(segs[i].x - segs[j].x)
      if (dx > 80) continue
      const overlapY = Math.min(segs[i].yMax, segs[j].yMax) - Math.max(segs[i].yMin, segs[j].yMin)
      if (overlapY > 0.5) {
        minSpacing = Math.min(minSpacing, dx)
      }
    }
  }
  return minSpacing
}

/**
 * Counts how many routed edges intersect any non-endpoint card (+margin).
 */
export function countNonEndpointIntersections(
  routedEdges: RoutedEdge[],
  nodes: RoutingNodeInput[],
  margin = DEFAULT_OBSTACLE_MARGIN,
): Array<{ edgeKey: string; cardId: string }> {
  const hits: Array<{ edgeKey: string; cardId: string }> = []
  for (const e of routedEdges) {
    for (const n of nodes) {
      if (n.id === e.sourceId || n.id === e.targetId) continue
      if (polylineIntersectsRect(e.points, n.rect, margin)) {
        hits.push({ edgeKey: e.key, cardId: n.id })
      }
    }
  }
  return hits
}

/**
 * Builds compact cross-lane jump pills for a focused single-lane scope.
 */
export function buildCrossLaneJumpPills(
  allNodes: Array<{
    id: string
    lane: string
    stage: number
    title: string
    narrowedState?: FlowNarrowedState
    exits: Array<{ key: string; targetId?: string; targetIds?: string[] }>
  }>,
  scopeLane: string,
  viewMode: 'narrowed' | 'full',
  formatText: (raw: string) => string = (s) => s,
): JumpPillInfo[] {
  if (scopeLane === 'all') return []
  const byId = new Map(allNodes.map((n) => [n.id, n]))
  const pills: JumpPillInfo[] = []

  const fmtShort = (raw: string) => {
    const formatted = formatText(raw)
    return formatted.length > 14 ? `${formatted.slice(0, 14)}…` : formatted
  }

  for (const node of allNodes) {
    const srcState = node.narrowedState ?? 'surviving'
    if (viewMode === 'narrowed' && srcState !== 'surviving') continue
    for (const ex of node.exits) {
      for (const tid of getExitTargetIds(ex)) {
        const target = byId.get(tid)
        if (!target) continue
        const dstState = target.narrowedState ?? 'surviving'
        if (viewMode === 'narrowed' && dstState !== 'surviving') continue

        if (node.lane === scopeLane && target.lane !== scopeLane) {
          const safeLane = formatText(target.lane)
          const safeTitle = formatText(target.title)
          const shortTitle = fmtShort(target.title)
          pills.push({
            edgeKey: `${node.id}:${ex.key}:${target.id}`,
            direction: 'out',
            nodeId: node.id,
            exitKey: ex.key,
            otherNodeId: target.id,
            otherLane: target.lane,
            otherStage: target.stage,
            otherTitle: safeTitle,
            label: formatText(`→ ${safeLane} · Stage ${target.stage} (${shortTitle})`),
          })
        } else if (node.lane !== scopeLane && target.lane === scopeLane) {
          const safeLane = formatText(node.lane)
          const safeTitle = formatText(node.title)
          const shortTitle = fmtShort(node.title)
          pills.push({
            edgeKey: `${node.id}:${ex.key}:${target.id}`,
            direction: 'in',
            nodeId: target.id,
            exitKey: ex.key,
            otherNodeId: node.id,
            otherLane: node.lane,
            otherStage: node.stage,
            otherTitle: safeTitle,
            label: formatText(`← ${safeLane} · Stage ${node.stage} (${shortTitle})`),
          })
        }
      }
    }
  }
  return pills
}
