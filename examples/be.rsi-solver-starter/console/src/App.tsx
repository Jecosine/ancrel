import { useEffect, useState } from 'react'
import { createHttpClient } from '@ancrel/client-core'
import {
  ActionBar, Divider, FieldGroup, Grid, Inline, Stack, Surface,
  Button, ErrorCard, Field, Progress, StatusBadge, Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow, TextInput,
} from '@ancrel/ui'
import { useExperiment } from '../.packages/console-stream'
import { DataTable, WorkspaceShell } from '@ancrel/workspace'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'
import { EventList } from '@ancrel/workspace/transcript'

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
  return <Grid as="ol" gap="inset">{tiers.map(t =>
    <Surface as="li" border="none" radius="none" key={t.tier}>
      <Stack gap="tight">
        <strong>{t.tier.split('_').slice(1).join(' ')}</strong>
        <StatusBadge status={t.verdict === 'passed' ? 'success' : t.verdict === 'failed' ? 'danger' : 'neutral'}
          label={t.verdict} />
        <small>{t.duration_ms} ms · {t.trust_level}</small>
        {t.reason_code && <small>{t.reason_code}</small>}
        {t.counterexamples.map(c => <p role="status" key={c.case_id} className="veto">
          Veto · {c.invariant_name} · {c.case_id}<br/>{c.summary}</p>)}
      </Stack>
    </Surface>
  )}</Grid>
}

function metric(node: Node, name: string) {
  const axis = node.metrics?.objectives.find(a => a.name === name)
  return axis ? axis.value.toFixed(3) : '—'
}

export default function App() {
  const [health, setHealth] = useState('Connecting…')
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
  const { experiment, archive, task, events, start } = useExperiment<Experiment, Archive>(api, setError)

  async function act(action: () => Promise<void>) {
    setError(''); setBusy(true)
    try { await action() } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function run() {
    const r = await write<Experiment>('experiments', { seed: 17, max_generations: generations,
      max_evaluations: generations, wait: false })
    setNode(undefined)
    setCandidateDiff(undefined)
    start(r)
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
    setCandidateDiff(undefined)
    setNode(archive?.nodes.find(n => n.candidate_id === id))
    setCandidateDiff(await api.json<Diff>('experiments/' + task + '/diff?candidate_id=' + encodeURIComponent(id)))
  }
  const running = experiment && ['queued', 'running'].includes(experiment.status)
  return <WorkspaceShell preset="workbench" titleBar={<Inline as="header" justify="between" gap="gap" className="identity">
    <strong>Solver Starter</strong><StatusBadge status={health === 'Host offline' ? 'danger' : 'info'} label={health} />
  </Inline>}>
    <Stack as="article" padding="inset" gap="inset"><h1>Scheduling experiments</h1>
      <Inline align="end" gap="gap"><Field label="Generation limit"><TextInput type="number" min="1" max="12"
        value={generations} onChange={e => setGenerations(Number(e.target.value))} /></Field>
        <Button variant="primary" disabled={busy || running || generations < 1 || generations > 12}
          onClick={() => act(run)}>Run experiment</Button></Inline>
      {error && <ErrorCard title="Unable to complete request" detail={error} />}
      {experiment && <Stack as="section" gap="inset">
        <Divider />
        <h2>Budget <StatusBadge status={running ? 'info' : 'neutral'} label={experiment.status} /></h2>
        <Grid gap="inset">{Object.entries(experiment.budget_limits || {}).map(([key, cap]) => {
          const used = experiment.budget_usage?.[key.replace('max_', 'consumed_')] || 0
          return <div key={key}>
            <Progress label={key.slice(4).replaceAll('_', ' ')} value={used} max={cap || 1} />
            <small>{Number(used.toFixed(3))} / {cap}</small>
          </div>
        })}</Grid></Stack>}
      {archive && <Stack as="section" gap="inset">
        <Divider />
        <h2>Pareto frontier</h2>
        <DataTable label="Pareto frontier" rows={archive.nodes.filter(n => archive.frontier_ids.includes(n.candidate_id))}
          rowKey={n => n.candidate_id} columns={[
          {id:'candidate',header:'Candidate',cell:n => <Button disabled={busy} onClick={() => act(() => inspect(n.candidate_id))}>{
            n.generation ? 'Generation ' + n.generation : 'Incumbent'}</Button>},
          {id:'gap',header:'Gap',cell:n => metric(n,'optimality_gap')},
          {id:'time',header:'Time (ms)',cell:n => metric(n,'solve_time_ms')},
          {id:'memory',header:'Peak (MiB)',cell:n => metric(n,'peak_memory_mb')}]}/>
        <h2>Behavior grid</h2>
        <Table caption="Mean runtime by search family">
          <TableHeader><TableRow>
            <TableHead scope="col">Mean runtime</TableHead>
            {families.map(family => <TableHead key={family} scope="col">{family.replaceAll('_', ' ')}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>{buckets.map((bucket, index) => <TableRow key={bucket}>
            <TableHead scope="row">{bucketLabels[index]}</TableHead>
            {families.map(family => {
              const id = archive.cells[JSON.stringify([bucket, family])]
              const elite = archive.nodes.find(candidate => candidate.candidate_id === id)
              return <TableCell key={family}>{elite
                ? <Button disabled={busy} onClick={() => act(() => inspect(id))}>
                  Gap {metric(elite, 'optimality_gap')}
                </Button> : '—'}</TableCell>
            })}
          </TableRow>)}</TableBody>
        </Table>
        {node && <><h2>Generation {node.generation} evidence</h2><Funnel tiers={node.tier_outcomes}/>
          {candidateDiff && <UnifiedDiffBlock {...candidateDiff}/>}</>}
      </Stack>}
      {task && <Stack as="section" gap="inset">
        <Divider />
        <h2>Evolution events</h2><EventList events={events} label="Live evolution events"/></Stack>}
      <Stack as="section" gap="inset">
        <Divider />
        <h2>Draft review</h2>
        <ActionBar justify="start" gap="gap">
          <Button disabled={busy} onClick={() => act(() => open(false))}>Open draft</Button>
          {experiment?.best_candidate_id && !running && <Button disabled={busy} onClick={() => act(() => open(true))}>
            Review winner</Button>}
          {draft && !release && <><Button disabled={busy} onClick={() => act(patch)}>Try local search</Button>
            <Button disabled={busy} onClick={() => act(() => evaluate(false))}>Evaluate draft</Button>
            {winner && <Button disabled={busy} onClick={() => act(() => evaluate(true))}>Query sealed judge</Button>}</>}
        </ActionBar>
        {diff && <UnifiedDiffBlock {...diff}/>}
        {report && <><Funnel tiers={report.tier_outcomes}/><Button disabled={busy || !!release} onClick={() => act(async () => {
          const p = await write<{preview_id:string}>('releases/preview',{draft_id:draft!.draft_id,eval_run_id:report.eval_run.eval_run_id})
          setPreview(p.preview_id)
        })}>Preview release</Button></>}
        {(preview || release) && <FieldGroup columns="form" gap="inset">
          <Field label="Review reason" required>
            <TextInput disabled={busy} value={approval} onChange={e => setApproval(e.target.value)} />
          </Field>
          {!health.includes('dev_trusted_local') && <Field label="Reviewer token">
            <TextInput type="password" disabled={busy} value={token} onChange={e => setToken(e.target.value)} />
          </Field>}
        </FieldGroup>}
        {(preview || release) && <ActionBar justify="start">
          {preview && <Button disabled={busy || !approval.trim()} onClick={() => act(async () => {
            const r=await write<{release_id:string}>('releases/publish',{preview_id:preview,reason:approval},'POST',token)
            setRelease(r.release_id); setPreview('')
          })}>Approve and publish</Button>}
          {release && <Button disabled={busy || !approval.trim()} onClick={() => act(async () => {
            await write('releases/revert',{release_id:release,reason:approval},'POST',token)
            setRelease(''); setDraft(undefined); setReport(undefined); setDiff(undefined)
          })}>Revert release</Button>}
        </ActionBar>}
      </Stack>
    </Stack></WorkspaceShell>
}
