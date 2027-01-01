/**
 * Pure, DOM-free canvas interaction and focus-state helpers.
 */

import type { EdgeSemanticState } from './types.js'

/**
 * Computes scroll offsets that keep the content point under the pointer stationary
 * across a zoom transition while accounting for scroll container padding.
 */
export function computeZoomScrollOffset(params: {
  scrollLeft: number
  scrollTop: number
  pointerX: number
  pointerY: number
  paddingLeft: number
  paddingTop: number
  prevZoom: number
  nextZoom: number
}): { left: number; top: number } {
  const { scrollLeft, scrollTop, pointerX, pointerY, paddingLeft, paddingTop, prevZoom, nextZoom } = params
  const contentX = (scrollLeft + pointerX - paddingLeft) / prevZoom
  const contentY = (scrollTop + pointerY - paddingTop) / prevZoom
  return {
    left: Math.max(0, paddingLeft + contentX * nextZoom - pointerX),
    top: Math.max(0, paddingTop + contentY * nextZoom - pointerY),
  }
}

/**
 * Classifies a bundled output socket honestly so excluded or archived source nodes
 * never appear as decided/completed sockets.
 */
export function classifyBundledSocketState(params: {
  sourceStatus: string
  sourceNarrowedState: string
  exitCount: number
  exitKey?: string
  selectedOutcome: string | null | undefined
  targetStates: EdgeSemanticState[]
}): EdgeSemanticState {
  const { sourceStatus, sourceNarrowedState, exitCount, exitKey, selectedOutcome, targetStates } = params
  if (sourceNarrowedState !== 'surviving') {
    return 'excluded'
  }
  if (targetStates.length > 0) {
    if (targetStates.includes('decided')) return 'decided'
    if (targetStates.includes('planned')) return 'planned'
    if (targetStates.includes('unselected')) return 'unselected'
    return 'excluded'
  }
  if (exitCount === 1) {
    return sourceStatus === 'done' ? 'decided' : 'planned'
  }
  if (selectedOutcome !== null && selectedOutcome !== undefined) {
    if (exitKey !== undefined) {
      return selectedOutcome === exitKey ? 'decided' : 'excluded'
    }
    return 'decided'
  }
  return 'unselected'
}

/**
 * Computes intrinsic canvas dimensions strictly from intrinsic grid content,
 * base/extra paddings, and routed edge bounds — never using a wrapper's own
 * offsetWidth/offsetHeight as a floor.
 */
export function computeIntrinsicCanvasSize(params: {
  gridWidth: number
  gridHeight: number
  basePadLeft?: number
  basePadRight?: number
  basePadTop?: number
  basePadBottom?: number
  topPadExtra?: number
  rightMarginNeeded?: number
  bottomMarginNeeded?: number
  boundsMaxX?: number
  boundsMaxY?: number
  boundsPadding?: number
}): {
  width: number
  height: number
  neededRight: number
  neededBottom: number
} {
  const {
    gridWidth,
    gridHeight,
    basePadLeft = 26,
    basePadRight = 26,
    basePadTop = 28,
    basePadBottom = 32,
    topPadExtra = 0,
    rightMarginNeeded = 0,
    bottomMarginNeeded = 0,
    boundsMaxX = 0,
    boundsMaxY = 0,
    boundsPadding = 20,
  } = params

  const safeGridW = Math.max(0, gridWidth)
  const safeGridH = Math.max(0, gridHeight)
  const neededRight = Math.max(0, Math.ceil(rightMarginNeeded + 12 - basePadRight))
  const neededBottom = Math.max(0, Math.ceil(bottomMarginNeeded + 12 - basePadBottom))
  const padRight = basePadRight + neededRight
  const padTop = basePadTop + Math.max(0, topPadExtra)
  const padBottom = basePadBottom + neededBottom

  const contentW = basePadLeft + safeGridW + padRight
  const contentH = padTop + safeGridH + padBottom
  const routedW = boundsMaxX > 0 ? Math.ceil(boundsMaxX + boundsPadding) : 0
  const routedH = boundsMaxY > 0 ? Math.ceil(boundsMaxY + boundsPadding) : 0

  return {
    width: Math.max(contentW, routedW),
    height: Math.max(contentH, routedH),
    neededRight,
    neededBottom,
  }
}

/**
 * Computes whether stage-level horizontal focus is inactive, partial, or complete
 * while ignoring hidden stage indices or stages without visible nodes in the current view.
 */
export function computeStageFocusState(params: {
  stages: Array<{ stageIndex: number; nodes: Array<{ narrowedState: string }> }>
  expandedStageIds: number[]
  viewMode: 'narrowed' | 'full'
}): {
  visibleExpandedCount: number
  allStagesExpanded: boolean
  hasPartialStageFocus: boolean
} {
  const { stages, expandedStageIds, viewMode } = params
  const expandedSet = new Set(expandedStageIds)
  const visibleStages = stages.filter((stage) =>
    viewMode === 'narrowed'
      ? stage.nodes.some((n) => n.narrowedState === 'surviving')
      : stage.nodes.length > 0,
  )
  const visibleExpandedCount = visibleStages.filter((s) => expandedSet.has(s.stageIndex)).length
  const allStagesExpanded = visibleStages.length > 0 && visibleExpandedCount === visibleStages.length
  const hasPartialStageFocus = visibleExpandedCount > 0 && !allStagesExpanded
  return { visibleExpandedCount, allStagesExpanded, hasPartialStageFocus }
}
