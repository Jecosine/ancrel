// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StageFlowCanvas, type FlowNode } from '../src'

const NODES: FlowNode[] = [
  {
    id: 'p',
    lane: 'core',
    stage: 1,
    kind: 'task',
    title: 'Parent',
    status: 'done',
    selectedOutcome: 'a',
    exits: [
      { key: 'a', label: 'A', targetId: 't' },
      { key: 'b', label: 'B', targetId: 'x' },
    ],
  },
  {
    id: 'c1',
    parentId: 'p',
    isSubNode: true,
    lane: 'core',
    stage: 1,
    kind: 'task',
    title: 'Child',
    status: 'done',
    exits: [],
  },
  { id: 't', lane: 'core', stage: 2, kind: 'task', title: 'Target', status: 'planned', exits: [] },
  {
    id: 'x',
    lane: 'core',
    stage: 2,
    kind: 'task',
    title: 'Excluded',
    status: 'planned',
    narrowedState: 'excluded',
    exits: [],
  },
]

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('StageFlowCanvas regressions', () => {
  it('cancels duplicate Fit rAF callbacks and leaves zero stale callbacks after unmount', () => {
    const callbacks = new Map<number, FrameRequestCallback>()
    let nextId = 1
    let executedAfterUnmount = 0
    let unmounted = false

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextId++
      callbacks.set(id, (ts) => {
        if (unmounted) executedAfterUnmount += 1
        cb(ts)
      })
      return id
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      callbacks.delete(id)
    })

    const { getByRole, unmount } = render(<StageFlowCanvas nodes={NODES} fitOnMount={false} />)
    const fitBtn = getByRole('button', { name: 'Fit to canvas' })
    for (let i = 0; i < 20; i += 1) {
      fireEvent.click(fitBtn)
    }

    expect(callbacks.size).toBeLessThanOrEqual(1)
    unmounted = true
    unmount()
    expect(callbacks.size).toBe(0)

    for (const cb of [...callbacks.values()]) cb(0)
    expect(executedAfterUnmount).toBe(0)
  })

  it('ignores Escape when a native <dialog open> is present and collapses once closed', () => {
    const { container } = render(
      <StageFlowCanvas nodes={NODES} defaultExpandedSubDagIds={['p']} fitOnMount={false} />,
    )
    expect(container.querySelectorAll('.ac-Flow-subdagFrame')).toHaveLength(1)

    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.appendChild(dialog)
    try {
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(container.querySelectorAll('.ac-Flow-subdagFrame')).toHaveLength(1)
    } finally {
      dialog.remove()
    }

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(container.querySelectorAll('.ac-Flow-subdagFrame')).toHaveLength(0)
  })
})
