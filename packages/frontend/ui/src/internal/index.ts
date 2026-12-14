import * as React from 'react'

// Internal state and measurement utilities shared by the two React packages.
export function useControllableState<T>(
  name: string, value: T | undefined, initial: T, onChange?: (next: T) => void,
) {
  const [local, setLocal] = React.useState(() => initial)
  const controlled = value !== undefined
  const wasControlled = React.useRef(controlled)
  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && controlled !== wasControlled.current) {
      console.warn(name + ' changed between controlled and uncontrolled state.')
    }
    wasControlled.current = controlled
  }, [controlled, name])
  function request(next: T) {
    if (!controlled) setLocal(() => next)
    onChange?.(next)
  }
  return [controlled ? value : local, request, setLocal] as const
}

interface ViewportSnapshot {
  height: number
  offsetTop: number
  layoutHeight: number
  keyboard: number
}

type ReadViewport = (snapshot: ViewportSnapshot) => (() => void) | undefined

function viewportChannel(view: Window) {
  const viewport = view.visualViewport
  const readers = new Set<ReadViewport>()
  let readFrame: number | undefined
  let writeFrame: number | undefined
  function schedule() {
    if (readFrame !== undefined) return
    readFrame = view.requestAnimationFrame(() => {
      readFrame = undefined
      const layoutHeight = view.innerHeight
      const height = viewport?.height ?? layoutHeight
      const offsetTop = viewport?.offsetTop ?? 0
      const keyboard = Math.max(0, layoutHeight - height - offsetTop)
      const snapshot = { height, offsetTop, layoutHeight, keyboard }
      const writes = Array.from(readers, read => [read, read(snapshot)] as const)
      writeFrame = view.requestAnimationFrame(() => {
        writeFrame = undefined
        for (const [read, write] of writes) if (readers.has(read)) write?.()
      })
    })
  }
  viewport?.addEventListener('resize', schedule)
  viewport?.addEventListener('scroll', schedule)
  view.addEventListener('resize', schedule)
  function release(read: ReadViewport) {
    readers.delete(read)
    if (readers.size) return
    viewport?.removeEventListener('resize', schedule)
    viewport?.removeEventListener('scroll', schedule)
    view.removeEventListener('resize', schedule)
    if (readFrame !== undefined) view.cancelAnimationFrame(readFrame)
    if (writeFrame !== undefined) view.cancelAnimationFrame(writeFrame)
    channels.delete(view.document)
  }
  return { readers, schedule, release }
}

const channels = new WeakMap<Document, ReturnType<typeof viewportChannel>>()

export function observeViewport(element: Element, read: ReadViewport) {
  const doc = element.ownerDocument
  const channel = channels.get(doc) ?? viewportChannel(doc.defaultView!)
  channels.set(doc, channel)
  channel.readers.add(read)
  channel.schedule()
  return { schedule: channel.schedule, disconnect: () => channel.release(read) }
}
