import { useEffect, useState } from 'react'
import { createHttpClient, subscribe } from '@ancrel/client-core'
import { Button } from '@ancrel/ui'
import { DataTable, WorkspaceShell } from '@ancrel/workspace'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'
import { EventList, type EventRecord } from '@ancrel/workspace/transcript'

const api = createHttpClient({ baseUrl: location.origin + '/api/v1/' })
const families = ['greedy', 'local_search', 'tabu_like']
const buckets = ['under_50ms', '50_to_250ms', 'over_250ms']
const bucketLabels = ['< 50 ms', '50–250 ms', '≥ 250 ms']
type Tier = { tier: string; verdict: string; trust_level: string; reason_code?: string
  duration_ms: number; counterexamples: { case_id: string; invariant_name: string; summary: string }[] }
type Metrics = { objectives: { name: string; value: number }[] }
type Node = { candidate_id: string; generation: number; metrics?: Metrics; tier_outcomes: Tier[] }
type Archive = { cells: Record<string, string>; frontier_ids: string[]; nodes: Node[] }
type Experiment = { experiment_id: string; status: string; budget_usage?: Record<string, number>
  budget_limits?: Record<string, number>; best_candidate_id?: string }
type Draft = { draft_id: string; base_revision: string; draft_revision: number }
type Diff = { label: string; diff: string }
type Report = { eval_run: { eval_run_id: string }; tier_outcomes: Tier[] }

function write<T>(path: string, body: object, method = 'POST', token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(), 'X-Actor': token === undefined ? 'agent' : 'reviewer' }
  if (token) headers.Authorization = 'Bearer ' + token
  return api.json<T>(path, { method, body: JSON.stringify(body), headers })
}

function Funnel({ tiers }: { tiers: Tier[] }) {
  return <ol className="funnel">{tiers.map(t => <li key={t.tier}>
    <strong>{t.tier.split('_').slice(1).join(' ')}</strong>
    <span className={'verdict ' + t.verdict}>{t.verdict}</span>
    <small>{t.duration_ms} ms · {t.trust_level}</small>
    {t.reason_code && <small>{t.reason_code}</small>}
    {t.counterexamples.map(c => <p role="status" key={c.case_id} className="veto">
      Veto · {c.invariant_name} · {c.case_id}<br/>{c.summary}</p>)}
  </li>)}</ol>
}

function metric(node: Node, name: string) {
  const axis = node.metrics?.objectives.find(a => a.name === name)
  return axis ? axis.value.toFixed(3) : '—'
}

export default function App() {
  const [health, setHealth] = useState('Connecting…')
  const [task, setTask] = useState('')
  const [experiment, setExperiment] = useState<Experiment>()
  const [archive, setArchive] = useState<Archive>()
  const [events, setEvents] = useState<EventRecord[]>([])
  const [node, setNode] = useState<Node>()
  const [candidateDiff, setCandidateDiff] = useState<Diff>()
  const [draft, setDraft] = useState<Draft>()
  const [diff, setDiff] = useState<Diff>()
  const [report, setReport] = useState<Report>()
  const [preview, setPreview] = useState('')
  const [release, setRelease] = useState('')
  const [approval, setApproval] = useState('')
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [winner, setWinner] = useState('')
  const [generations, setGenerations] = useState(2)
  useEffect(() => {
    void api.json<{ mode: string; ready: boolean }>('health')
      .then(h => setHealth(h.mode + (h.ready ? '' : ' · runner unavailable')))
      .catch(() => setHealth('Host offline'))
  }, [])
  useEffect(() => {
    if (!task) return
    const stop = new AbortController()
    void (async () => {
      for await (const frame of subscribe({ url: location.origin + '/api/v1/tasks/' + task + '/events',
        signal: stop.signal, commitCursor: 'on-dispatch', isTerminal: f => f.event === 'terminal',
        onUnexpectedEof: 'reconnect' })) {
        if (frame.event === 'heartbeat') continue
        const e = JSON.parse(frame.data)
        setEvents(old => old.some(x => x.seq === e.seq) ? old : [...old, {
          seq: e.seq, kind: e.type, runId: e.run_id, text: e.payload.next_operation_id || e.payload.status }])
        const [run, contents] = await Promise.all([
          api.json<Experiment>('experiments/' + task), api.json<Archive>('experiments/' + task + '/archive')])
        if (!stop.signal.aborted) { setExperiment(run); setArchive(contents) }
      }
    })().catch(e => { if (!stop.signal.aborted) setError(String(e)) })
    return () => stop.abort()
  }, [task])
  async function act(action: () => Promise<void>) {
    setError(''); setBusy(true)
    try { await action() } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function run() {
    const r = await write<Experiment>('experiments', { seed: 17, max_generations: generations,
      max_evaluations: generations, wait: false })
    setEvents([]); setArchive(undefined); setNode(undefined); setCandidateDiff(undefined)
    setExperiment(r); setTask(r.experiment_id)
  }
  async function open(fromWinner: boolean) {
    const d = await write<Draft>('drafts', fromWinner ? { experiment_id: task } : {})
    setDraft(d); setDiff(await api.json<Diff>('drafts/' + d.draft_id + '/diff'))
    setReport(undefined); setPreview(''); setRelease(''); setApproval(''); setWinner(fromWinner ? task : '')
  }
  async function patch() {
    if (!draft) return
    const path = 'drafts/' + draft.draft_id
    const d = await write<Draft>(path, { base_revision: draft.base_revision,
      expected_draft_revision: draft.draft_revision, search_family: 'local_search' }, 'PATCH')
    setDraft(d); setDiff(await api.json<Diff>(path + '/diff')); setReport(undefined); setPreview(''); setWinner('')
  }
  async function evaluate(sealed: boolean) {
    if (!draft) return
    const r = await write<Report>('evals', { draft_id: draft.draft_id,
      ...(sealed ? { experiment_id: winner, tier: 'tier2_sealed_holdout' } : {}) })
    setReport(r); setPreview('')
  }
  async function inspect(id: string) {
    setNode(archive?.nodes.find(n => n.candidate_id === id))
    setCandidateDiff(await api.json<Diff>('experiments/' + task + '/diff?candidate_id=' + encodeURIComponent(id)))
  }
  const running = experiment && ['queued', 'running'].includes(experiment.status)
  return <WorkspaceShell titleBar={<header><strong>Solver Starter</strong><span>{health}</span></header>}>
    <article><h1>Scheduling experiments</h1>
      <div className="actions"><label>Generation limit <input type="number" min="1" max="12"
        value={generations} onChange={e => setGenerations(Number(e.target.value))}/></label>
        <Button variant="primary" disabled={busy || running || generations < 1 || generations > 12}
          onClick={() => act(run)}>Run experiment</Button></div>
      {error && <p role="alert" className="veto">{error}</p>}
      {experiment && <section><h2>Budget <small>{experiment.status}</small></h2>
        <div className="meters">{Object.entries(experiment.budget_limits || {}).map(([key, cap]) => {
          const used = experiment.budget_usage?.[key.replace('max_', 'consumed_')] || 0
          return <label key={key}>{key.slice(4).replaceAll('_', ' ')}
            <progress value={used} max={cap || 1}/><small>{Number(used.toFixed(3))} / {cap}</small></label>
        })}</div></section>}
      {archive && <section><h2>Pareto frontier</h2>
        <DataTable label="Pareto frontier" rows={archive.nodes.filter(n => archive.frontier_ids.includes(n.candidate_id))}
          rowKey={n => n.candidate_id} columns={[
          {id:'candidate',header:'Candidate',cell:n => <button onClick={() => act(() => inspect(n.candidate_id))}>{
            n.generation ? 'Generation ' + n.generation : 'Incumbent'}</button>},
          {id:'gap',header:'Gap',cell:n => metric(n,'optimality_gap')},
          {id:'time',header:'Time (ms)',cell:n => metric(n,'solve_time_ms')},
          {id:'memory',header:'Peak (MiB)',cell:n => metric(n,'peak_memory_mb')}]}/>
        <h2>Behavior grid</h2><div className="scroll"><table><thead><tr><th>Mean runtime</th>
          {families.map(f => <th key={f}>{f.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>
          {buckets.map((b,i) => <tr key={b}><th>{bucketLabels[i]}</th>{families.map(f => {
            const id = archive.cells[JSON.stringify([b,f])]
            const elite = archive.nodes.find(n => n.candidate_id===id)
            return <td key={f}>{elite ? <button onClick={() => act(() => inspect(id))}>
              Gap {metric(elite,'optimality_gap')}</button> : '—'}</td>
          })}</tr>)}</tbody></table></div>
        {node && <><h2>Generation {node.generation} evidence</h2><Funnel tiers={node.tier_outcomes}/>
          {candidateDiff && <UnifiedDiffBlock {...candidateDiff}/>}</>}
      </section>}
      {task && <section><h2>Evolution events</h2><EventList events={events} label="Live evolution events"/></section>}
      <section><h2>Draft review</h2><div className="actions">
        <Button disabled={busy} onClick={() => act(() => open(false))}>Open draft</Button>
        {experiment?.best_candidate_id && !running && <Button disabled={busy} onClick={() => act(() => open(true))}>
          Review winner</Button>}
        {draft && !release && <><Button disabled={busy} onClick={() => act(patch)}>Try local search</Button>
          <Button disabled={busy} onClick={() => act(() => evaluate(false))}>Evaluate draft</Button>
          {winner && <Button disabled={busy} onClick={() => act(() => evaluate(true))}>Query sealed judge</Button>}</>}
      </div>{diff && <UnifiedDiffBlock {...diff}/>}
      {report && <><Funnel tiers={report.tier_outcomes}/><Button disabled={busy || !!release} onClick={() => act(async () => {
        const p = await write<{preview_id:string}>('releases/preview',{draft_id:draft!.draft_id,eval_run_id:report.eval_run.eval_run_id})
        setPreview(p.preview_id)
      })}>Preview release</Button></>}
      {(preview || release) && <div className="approval"><label>Review reason<input value={approval}
        onChange={e => setApproval(e.target.value)}/></label>{!health.includes('dev_trusted_local') &&
        <label>Reviewer token<input type="password" value={token} onChange={e => setToken(e.target.value)}/></label>}
        {preview && <Button disabled={busy || !approval.trim()} onClick={() => act(async () => {
          const r=await write<{release_id:string}>('releases/publish',{preview_id:preview,reason:approval},'POST',token)
          setRelease(r.release_id); setPreview('')
        })}>Approve and publish</Button>}
        {release && <Button disabled={busy || !approval.trim()} onClick={() => act(async () => {
          await write('releases/revert',{release_id:release,reason:approval},'POST',token)
          setRelease(''); setDraft(undefined); setReport(undefined); setDiff(undefined)
        })}>Revert release</Button>}</div>}</section>
    </article></WorkspaceShell>
}
