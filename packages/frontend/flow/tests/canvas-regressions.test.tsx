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

  it('observes only .ac-Flow-dagGrid and .ac-Flow-canvasScroll in ResizeObserver', () => {
    const observed: Element[] = []
    class FakeResizeObserver {
      observe(el: Element) {
        observed.push(el)
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)

    try {
      const { container } = render(<StageFlowCanvas nodes={NODES} fitOnMount={false} />)
      const classes = observed.map((el) => el.className)
      expect(classes.some((c) => c.includes('ac-Flow-dagGrid'))).toBe(true)
      expect(classes.some((c) => c.includes('ac-Flow-canvasScroll'))).toBe(true)
      expect(classes.some((c) => c.includes('ac-Flow-dagWrap'))).toBe(false)
      expect(classes.some((c) => c.includes('ac-Flow-shell'))).toBe(false)
      expect(classes.some((c) => c.includes('ac-Flow-zoomSizer'))).toBe(false)
      expect(container.querySelector('.ac-Flow-dagWrap')).not.toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('ignores inflated wrapper offsetWidth, shrinks on collapse, and avoids compounding neededRight', () => {
    const sameColNodes: FlowNode[] = [
      {
        id: 's1',
        lane: 'core',
        stage: 1,
        kind: 'task',
        title: 'Start',
        status: 'done',
        exits: [{ key: 'next', label: 'Next', targetId: 'end-a' }],
      },
      {
        id: 'end-a',
        lane: 'core',
        stage: 2,
        kind: 'task',
        title: 'End A',
        status: 'active',
        exits: [{ key: 'same', label: 'Same col', targetId: 'end-b' }],
      },
      {
        id: 'end-b',
        lane: 'core',
        stage: 2,
        kind: 'task',
        title: 'End B',
        status: 'planned',
        exits: [],
      },
    ]

    let gridW = 560
    let gridH = 300
    let endAX = 324
    let endBX = 324

    const protoOffsetW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    const protoOffsetH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
    const origGetRect = HTMLElement.prototype.getBoundingClientRect

    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        // Deliberately inflate wrapper/shell offsetWidth to prove sizing never reads them.
        if (this.classList.contains('ac-Flow-dagWrap') || this.classList.contains('ac-Flow-shell')) {
          return 9999
        }
        if (this.classList.contains('ac-Flow-dagGrid')) return gridW
        return protoOffsetW?.get?.call(this) ?? 0
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.classList.contains('ac-Flow-dagWrap') || this.classList.contains('ac-Flow-shell')) {
          return 8888
        }
        if (this.classList.contains('ac-Flow-dagGrid')) return gridH
        return protoOffsetH?.get?.call(this) ?? 0
      },
    })
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      if (this.classList.contains('ac-Flow-dagWrap')) {
        return new DOMRect(0, 0, 9999, 8888)
      }
      const nodeId = this.getAttribute('data-node-id')
      if (nodeId === 's1') return new DOMRect(26, 40, 236, 90)
      if (nodeId === 'end-a') return new DOMRect(endAX, 40, 236, 90)
      if (nodeId === 'end-b') return new DOMRect(endBX, 160, 236, 90)
      return origGetRect.call(this)
    }

    try {
      const { container } = render(<StageFlowCanvas nodes={sameColNodes} fitOnMount={false} />)
      const shell = container.querySelector('.ac-Flow-shell') as HTMLElement
      const sizer = container.querySelector('.ac-Flow-zoomSizer') as HTMLElement
      const edgesSvg = container.querySelector('.ac-Flow-edgesSvg') as SVGElement
      const stage2Toggle = container.querySelector('[data-stage-toggle="2"]') as HTMLButtonElement

      const initialShellW = parseFloat(shell.style.width)
      const initialSvgW = Number(edgesSvg.getAttribute('width'))
      expect(initialShellW).toBeLessThan(1000)
      expect(initialShellW).toBe(initialSvgW)
      // Content-box shell width equals svg size (no hardcoded +2 border bump on shell).
      expect(parseFloat(sizer.style.width)).toBe(initialShellW)

      // 5 expand/collapse round trips simulating stage-2 splitting (absorbing same_col edge).
      for (let i = 0; i < 5; i += 1) {
        gridW = 860
        gridH = 320
        endBX = 624
        fireEvent.click(stage2Toggle)
        const expandedW = parseFloat(shell.style.width)
        expect(expandedW).toBeGreaterThan(initialShellW)

        gridW = 560
        gridH = 300
        endAX = 324
        endBX = 324
        fireEvent.click(stage2Toggle)
        const collapsedW = parseFloat(shell.style.width)
        const collapsedSvgW = Number(edgesSvg.getAttribute('width'))
        expect(collapsedW).toBe(initialShellW)
        expect(collapsedSvgW).toBe(initialSvgW)
      }
    } finally {
      if (protoOffsetW) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', protoOffsetW)
      if (protoOffsetH) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', protoOffsetH)
      HTMLElement.prototype.getBoundingClientRect = origGetRect
    }
  })
})
