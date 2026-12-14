import { useCallback, useEffect, useRef, useState } from 'react'
import { subscribe, type HttpClient } from '@ancrel/client-core'
import { createRafEventBuffer, type EventRecord } from '@ancrel/workspace/transcript'

type ReportError = (message: string) => void
type Refresh = (task: string, signal: AbortSignal) => Promise<void>

// Each effect owns a cursor, event buffer and at most one pending refresh.
// A burst during a slow read schedules one trailing read without blocking SSE.
export function useTaskStream(task: string, report: ReportError, read?: Refresh) {
  const [snapshot, setSnapshot] = useState<{ task: string; events: readonly EventRecord[] }>()
  const refresh = useRef<() => void>(() => {})
  useEffect(() => {
    setSnapshot(undefined)
    if (!task) return
    const stop = new AbortController()
    const seen = new Set<number>()
    const buffer = createRafEventBuffer(events => setSnapshot({ task, events }))
    let timer: ReturnType<typeof setTimeout> | undefined
    let pending = false
    let dirty = false
    function fail(error: unknown) {
      if (!stop.signal.aborted) report(String(error))
    }
    function schedule() {
      if (!read || stop.signal.aborted) return
      dirty = true
      if (pending || timer !== undefined) return
      timer = setTimeout(async () => {
        timer = undefined
        pending = true
        dirty = false
        try {
          await read(task, stop.signal)
        } catch (error) {
          fail(error)
        } finally {
          pending = false
          if (dirty) schedule()
        }
      }, 100)
    }
    refresh.current = schedule
    schedule()
    async function listen() {
      const frames = subscribe({
        url: location.origin + '/api/v1/tasks/' + encodeURIComponent(task) + '/events',
        signal: stop.signal, commitCursor: 'on-dispatch', onUnexpectedEof: 'reconnect',
        isTerminal: frame => frame.event === 'terminal',
      })
      for await (const frame of frames) {
        if (stop.signal.aborted) break
        if (frame.event === 'heartbeat') continue
        const event = JSON.parse(frame.data)
        if (event.task_id !== task || !Number.isSafeInteger(event.seq) || seen.has(event.seq)) continue
        seen.add(event.seq)
        const data = event.payload ?? {}
        buffer.push({ seq: event.seq, kind: event.type, runId: event.run_id,
          text: data.prompt || data.verdict || data.next_operation_id || data.status || data.response })
        schedule()
      }
      buffer.flush()
    }
    void listen().catch(fail)
    return () => {
      stop.abort()
      clearTimeout(timer)
      buffer.dispose()
      refresh.current = () => {}
    }
  }, [task, report, read])
  return { events: snapshot?.task === task ? snapshot.events : [], refresh: () => refresh.current() }
}

export function useExperiment<Run extends { experiment_id: string }, Archive>(client: HttpClient, report: ReportError) {
  const [snapshot, setSnapshot] = useState<{ experiment: Run; archive?: Archive }>()
  const task = snapshot?.experiment.experiment_id ?? ''
  const read = useCallback(async (id: string, signal: AbortSignal) => {
    const path = 'experiments/' + encodeURIComponent(id)
    const request = new AbortController()
    const options = { signal: AbortSignal.any([signal, request.signal]) }
    try {
      const [run, contents] = await Promise.all([
        client.json<Run>(path, options), client.json<Archive>(path + '/archive', options),
      ])
      if (!signal.aborted && run.experiment_id === id) {
        setSnapshot(current => current?.experiment.experiment_id === id
          ? { experiment: run, archive: contents } : current)
      }
    } finally {
      request.abort()
    }
  }, [client])
  const { events, refresh } = useTaskStream(task, report, read)
  function start(run: Run) {
    setSnapshot({ experiment: run })
  }
  return { task, ...snapshot, events, start, refresh }
}
