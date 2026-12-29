/**
 * Pure, DOM-free helpers for horizontal stage sub-columns and in-place
 * nested sub-DAG decomposition.
 */

import { getExitTargetIds } from './routing.js'
import type {
  DynamicSubDag,
  DynamicSubDagMapResult,
  FlowExit,
  FlowNode,
  StageSubColumnNode,
} from './types.js'

/**
 * Splits a stage's nodes into horizontal topological sub-columns using longest-path depth
 * over intra-stage edges. Returns a single sub-column if the stage has no serial dependencies.
 * Deterministic and cycle-safe.
 */
export function computeStageSubColumns<T extends StageSubColumnNode>(stageNodes: T[]): T[][] {
  if (stageNodes.length <= 1) return stageNodes.length === 0 ? [] : [[stageNodes[0]]]

  const byId = new Map<string, T>()
  const origIdx = new Map<string, number>()
  stageNodes.forEach((n, i) => {
    byId.set(n.id, n)
    origIdx.set(n.id, i)
  })

  const adj = new Map<string, string[]>()
  const indegree = new Map<string, number>()
  for (const n of stageNodes) {
    adj.set(n.id, [])
    indegree.set(n.id, 0)
  }

  for (const n of stageNodes) {
    const outs = adj.get(n.id)!
    for (const ex of n.exits) {
      for (const tid of getExitTargetIds(ex)) {
        if (tid === n.id || !byId.has(tid) || outs.includes(tid)) continue
        outs.push(tid)
        indegree.set(tid, (indegree.get(tid) ?? 0) + 1)
      }
    }
  }

  const hasIntraEdge = Array.from(adj.values()).some((list) => list.length > 0)
  if (!hasIntraEdge) {
    return [stageNodes]
  }

  const depth = new Map<string, number>()
  const remaining = new Set<string>(stageNodes.map((n) => n.id))
  for (const id of remaining) depth.set(id, 0)

  while (remaining.size > 0) {
    const ready = Array.from(remaining).filter((id) => (indegree.get(id) ?? 0) === 0)
    let pick: string
    if (ready.length > 0) {
      ready.sort((a, b) => (origIdx.get(a) ?? 0) - (origIdx.get(b) ?? 0))
      pick = ready[0]
    } else {
      pick = Array.from(remaining).sort((a, b) => {
        const da = indegree.get(a) ?? 0
        const db = indegree.get(b) ?? 0
        if (da !== db) return da - db
        return (origIdx.get(a) ?? 0) - (origIdx.get(b) ?? 0)
      })[0]
    }
    remaining.delete(pick)
    const curD = depth.get(pick) ?? 0
    for (const nxt of adj.get(pick) ?? []) {
      if (!remaining.has(nxt)) continue
      depth.set(nxt, Math.max(depth.get(nxt) ?? 0, curD + 1))
      indegree.set(nxt, Math.max(0, (indegree.get(nxt) ?? 0) - 1))
    }
  }

  const maxDepth = Math.max(...Array.from(depth.values()))
  const cols: T[][] = Array.from({ length: maxDepth + 1 }, () => [])
  for (const n of stageNodes) {
    cols[depth.get(n.id) ?? 0].push(n)
  }
  return cols.filter((c) => c.length > 0)
}

/**
 * Separates internal sub-DAG child nodes from top-level macro nodes.
 *
 * A node `n` is classified as an internal sub-DAG child of `parent` iff:
 *   1. `n.parentId` references an existing non-self node in `nodes`.
 *   2. Either `n.isSubNode === true`, OR `parent`'s own exits do NOT directly target `n.id`
 *      (so normal downstream macro nodes stay top-level cards).
 */
export function buildDynamicSubDagMap<TMeta = unknown>(
  nodes: FlowNode<TMeta>[],
  viewMode: 'narrowed' | 'full' = 'narrowed',
): DynamicSubDagMapResult<TMeta> {
  const byId = new Map<string, FlowNode<TMeta>>()
  const parentExitTargets = new Map<string, Set<string>>()
  for (const n of nodes) {
    byId.set(n.id, n)
  }
  for (const n of nodes) {
    const tset = new Set<string>()
    for (const ex of n.exits) {
      for (const tid of getExitTargetIds(ex)) {
        tset.add(tid)
      }
    }
    parentExitTargets.set(n.id, tset)
  }

  const directParentByChild = new Map<string, string>()
  for (const n of nodes) {
    const pid = n.parentId
    if (!pid || pid === n.id || !byId.has(pid)) continue
    const isInternal = Boolean(n.isSubNode) || !parentExitTargets.get(pid)!.has(n.id)
    if (!isInternal) continue
    if (viewMode === 'narrowed' && n.status === 'archived') continue
    directParentByChild.set(n.id, pid)
  }

  // Hoist nested grandchildren up to their root macro ancestor (cycle-guarded).
  const subNodeToParent = new Map<string, string>()
  const rawChildrenByParent = new Map<string, FlowNode<TMeta>[]>()
  for (const [childId, directPid] of directParentByChild.entries()) {
    let rootPid = directPid
    const seen = new Set<string>([childId])
    while (directParentByChild.has(rootPid) && !seen.has(rootPid)) {
      seen.add(rootPid)
      rootPid = directParentByChild.get(rootPid)!
    }
    if (rootPid === childId || seen.has(rootPid)) continue
    subNodeToParent.set(childId, rootPid)
    const list = rawChildrenByParent.get(rootPid) ?? []
    list.push(byId.get(childId)!)
    rawChildrenByParent.set(rootPid, list)
  }

  const macroNodes = nodes.filter((n) => !subNodeToParent.has(n.id))
  const subDagByParent = new Map<string, DynamicSubDag<TMeta>>()

  for (const [parentId, children] of rawChildrenByParent.entries()) {
    if (children.length === 0) continue
    const childIdSet = new Set(children.map((c) => c.id))
    const subCols = computeStageSubColumns(children)
    const subColByNodeId = new Map<string, number>()
    subCols.forEach((col, cIdx) => {
      for (const child of col) {
        subColByNodeId.set(child.id, cIdx)
      }
    })

    const hasSiblingIn = new Set<string>()
    const hasSiblingOut = new Set<string>()
    const hasExternalOut = new Set<string>()
    for (const child of children) {
      for (const ex of child.exits) {
        for (const tid of getExitTargetIds(ex)) {
          if (childIdSet.has(tid) && tid !== child.id) {
            hasSiblingOut.add(child.id)
            hasSiblingIn.add(tid)
          } else if (byId.has(tid) && tid !== child.id) {
            hasExternalOut.add(child.id)
          }
        }
      }
    }

    const entryNodeIds = children
      .filter((c) => !hasSiblingIn.has(c.id))
      .map((c) => c.id)
    if (entryNodeIds.length === 0 && subCols.length > 0 && subCols[0].length > 0) {
      entryNodeIds.push(subCols[0][0].id)
    }

    const exitNodeIds = children
      .filter((c) => hasExternalOut.has(c.id) || !hasSiblingOut.has(c.id))
      .map((c) => c.id)
    if (exitNodeIds.length === 0 && subCols.length > 0) {
      const lastCol = subCols[subCols.length - 1]
      for (const c of lastCol) exitNodeIds.push(c.id)
    }

    subDagByParent.set(parentId, {
      parentId,
      children,
      subCols,
      colCount: Math.max(1, subCols.length),
      subColByNodeId,
      entryNodeIds,
      exitNodeIds,
      childIdSet,
    })
  }

  return { subDagByParent, subNodeToParent, macroNodes }
}

/**
 * Resolves effective outgoing targets for a sub-DAG child node when its parent is expanded.
 * Preserves all explicit sibling and external targets, and falls back to the parent macro
 * node's outgoing targets on exit children with no explicit external targets (preserving every
 * unmatched parent exit key).
 */
export function resolveSubChildEffectiveExits<TMeta = unknown>(
  child: FlowNode<TMeta>,
  subDag: DynamicSubDag<TMeta>,
  parent: FlowNode<TMeta>,
): Array<{ exit: FlowExit; targets: string[]; synthetic: boolean }> {
  const result: Array<{ exit: FlowExit; targets: string[]; synthetic: boolean }> = child.exits.map(
    (ex) => ({
      exit: ex,
      targets: getExitTargetIds(ex),
      synthetic: false,
    }),
  )

  const hasExplicitExternal = result.some((r) =>
    r.targets.some((tid) => !subDag.childIdSet.has(tid) && tid !== parent.id),
  )
  if (hasExplicitExternal) {
    return result
  }

  if (!subDag.exitNodeIds.includes(child.id)) {
    return result
  }
  const hasSiblingOut = result.some((r) =>
    r.targets.some((tid) => subDag.childIdSet.has(tid)),
  )
  if (hasSiblingOut) {
    return result
  }

  const parentOutgoing = parent.exits.filter((pex) => getExitTargetIds(pex).length > 0)
  if (parentOutgoing.length === 0) {
    return result
  }

  const childByKey = new Map(result.map((r) => [r.exit.key, r]))
  for (const pex of parentOutgoing) {
    const match = childByKey.get(pex.key)
    if (match) {
      for (const tid of getExitTargetIds(pex)) {
        if (!match.targets.includes(tid)) match.targets.push(tid)
      }
    } else {
      result.push({
        exit: { ...pex },
        targets: getExitTargetIds(pex),
        synthetic: true,
      })
    }
  }
  return result
}
