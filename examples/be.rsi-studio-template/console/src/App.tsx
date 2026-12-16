import { useEffect, useState } from 'react'
import { ProviderSettings, useStrategy } from './providers'
import type { ModelSelection } from '@ancrel/workspace/model'
import { createHttpClient } from '@ancrel/client-core'
import { ActionBar, Divider, Inline, Stack, Button, ErrorCard, Field, StatusBadge, TextInput } from '@ancrel/ui'
import { useExperiment, useTaskStream } from '../.packages/console-stream'
import { ChatComposer, DataTable, WorkspaceShell } from '@ancrel/workspace'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'
import { EventList, Transcript, type TranscriptMessage } from '@ancrel/workspace/transcript'

const http = createHttpClient({ baseUrl: location.origin + '/api/v1/' })
type Bundle = Record<string, unknown>
type Draft = { draft_id: string; draft_revision: number; base_revision: string; bundle: Bundle }
type Outcome = { case_id: string; verdict: string; violations: string[] }
type Evaluation = { eval_run_id: string; verdict: string; outcomes: Outcome[] }
type Question = { intervention_id: string; target_revision: string; prompt: string }
type Result = Partial<Question> & { receipt: { task_id: string; state: string }; evaluation?: Evaluation }
type Patch = { diff: string; label: string }
type Preview = { preview_id: string; target_uri: string; patch: Patch }
function write<T>(path: string, data: object, method = 'POST', actor = 'agent') {
  return http.json<T>(path, { method, body: JSON.stringify(data), headers: {
    'Content-Type': 'application/json', 'X-Actor': actor, 'Idempotency-Key': crypto.randomUUID(),
  } })
}

type Experiment = {
  experiment_id: string
  base_revision: string
  status: string
  seed: number
  budget_limits: { max_evaluations: number }
  budget_usage: { consumed_evaluations: number }
}
type Archive = {
  archive_snapshot: { frontier_ids: string[] } | null
  nodes: { candidate_id: string; verdict: string; parent_ids: string[] }[]
}
type Comparison = {
  model: string
  reproducibility_seed: number
  recommendation: string
  arms: {
    arm_id: string
    consumed_budget: { consumed_evaluations: number }
    sealed_holdout: {
      candidate_digest: string
      verdict: string
      objectives: { name: string; value: number }[]
      comparisons: { objective: string; reference_digest: string; paired_delta: number; ci_low: number; ci_high: number }[]
    }
  }[]
}

function Effective({selection}: {selection: ModelSelection}) {
  return <p>Strategy · {selection.providerId} / {selection.modelId}
    {selection.params && ' · ' + JSON.stringify(selection.params)}</p>
}

function EvolutionPanel() {
  const settings = useStrategy()
  const { bindings, runnable, locked } = settings
  const [runModel, snapshot] = useState<ModelSelection>()
  const [comparisonModel, snapshotComparison] = useState<ModelSelection>()
  const [comparison, setComparison] = useState<Comparison>()
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')

  const { experiment, archive, start, refresh } = useExperiment<Experiment, Archive>(http, setError)

  async function perform(action: 'run' | 'compare') {
    setError('')
    if (!bindings || !runnable) return
    const overrides = locked ? {} : { bindings }
    setPending(action)
    try {
      if (action === 'run') {
        start(await write<Experiment>('experiments', { wait: false, ...overrides }))
        snapshot(bindings.roles.strategy)
        setComparison(undefined)
      } else if (action === 'compare') {
        setComparison(undefined)
        setComparison(await write<Comparison>('experiments/compare', experiment
          ? { base_revision: experiment.base_revision, seed: experiment.seed, ...experiment.budget_limits, ...overrides } : overrides))
        snapshotComparison(bindings.roles.strategy)
      }
    } catch (cause) {
      setError(String(cause))
    } finally {
      setPending('')
    }
  }

  function referenceName(digest: string) {
    const matches = comparison?.arms.filter(arm => arm.sealed_holdout.candidate_digest === digest) ?? []
    return matches.map(arm => arm.arm_id.replaceAll('_', ' ')).join(' / ') || digest.slice(0, 12)
  }

  return <Stack as="section" gap="inset" aria-labelledby="evolution-title">
    <Divider />
    <h2 id="evolution-title">Evolution</h2>
    <ProviderSettings settings={settings} />
    <ActionBar justify="start" gap="gap">
      <Button disabled={!!pending || !runnable} onClick={() => perform('run')}>Run experiment</Button>
      {experiment && <Button disabled={!!pending} onClick={refresh}>Refresh status and archive</Button>}
      <Button disabled={!!pending || !runnable} onClick={() => perform('compare')}>Compare four strategies</Button>
    </ActionBar>
    {pending && <p role="status">{pending === 'compare' ? 'Running blind comparison…' : 'Loading experiment…'}</p>}
    {error && <ErrorCard title="Unable to complete request" detail={error} />}
    {experiment && runModel && <Effective selection={runModel}/>}
    {experiment && <p>Experiment {experiment.experiment_id} · <StatusBadge status="info" label={experiment.status} /> · Evaluations {experiment.budget_usage.consumed_evaluations} / {experiment.budget_limits.max_evaluations}</p>}
    {archive && <DataTable label="Candidate archive" rows={archive.nodes} rowKey={node => node.candidate_id}
      columns={[{ id: 'candidate', header: 'Candidate', cell: node => node.candidate_id },
        { id: 'parents', header: 'Parents', cell: node => node.parent_ids.join(', ') || '—' },
        { id: 'verdict', header: 'Result', cell: node => node.verdict },
        { id: 'frontier', header: 'On frontier', cell: node => archive.archive_snapshot?.frontier_ids.includes(node.candidate_id) ? 'Yes' : 'No' }]} />}
    {comparison && <Stack as="section" gap="inset">
      <Divider />
      <h3>Four-strategy blind comparison</h3>
      {comparisonModel && <Effective selection={comparisonModel}/>}
      <p>{comparison.model} · Seed {comparison.reproducibility_seed} · {comparison.recommendation.replaceAll('_', ' ')}</p>
      <DataTable label="Sealed results by strategy" rows={comparison.arms} rowKey={arm => arm.arm_id}
        columns={[{ id: 'arm', header: 'Strategy', cell: arm => arm.arm_id.replaceAll('_', ' ') },
          { id: 'evaluations', header: 'Evaluations', cell: arm => arm.consumed_budget.consumed_evaluations },
          { id: 'result', header: 'Sealed result', cell: arm => arm.sealed_holdout.verdict },
          { id: 'score', header: 'Score', cell: arm => arm.sealed_holdout.objectives.map(o => o.name + ' ' + o.value.toFixed(3)).join(', ') || '—' },
          { id: 'interval', header: 'Paired difference (95% CI)', cell: arm => arm.sealed_holdout.comparisons.length
            ? <ul>{arm.sealed_holdout.comparisons.map((c, index) => <li key={index}>
              {c.objective} vs {referenceName(c.reference_digest)}: {c.paired_delta.toFixed(3)} [{c.ci_low.toFixed(3)}, {c.ci_high.toFixed(3)}]
            </li>)}</ul> : '—' }]} />
    </Stack>}
  </Stack>
}

function Evidence({ evaluation, canPreview, busy, inspect }: {
  evaluation: Evaluation; canPreview: boolean; busy: boolean; inspect(): void
}) {
  return <Stack as="section" gap="inset">
    <Divider />
    <h2>Evidence · {evaluation.verdict}</h2>
    <DataTable label="Support-summary evidence" rowKey={row => row.case_id} rows={evaluation.outcomes}
      columns={[
        { id: 'case', header: 'Case', cell: row => row.case_id },
        { id: 'result', header: 'Verdict', cell: row => row.verdict },
        { id: 'issues', header: 'Violations', cell: row => row.violations.join(', ') || '—' },
      ]} />
    {canPreview && <Button disabled={busy} onClick={inspect}>Preview release</Button>}
  </Stack>
}

function Approval({ preview, busy, reason, setReason, approve }: {
  preview: Preview; busy: boolean; reason: string; setReason(value: string): void; approve(): void
}) {
  return <Stack as="section" gap="inset">
    <Divider />
    <h2>Publish to {preview.target_uri}</h2>
    <Field label="Approval reason" required>
      <TextInput value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
    </Field>
    <Button disabled={busy || !reason.trim()} onClick={approve}>Approve and publish</Button>
  </Stack>
}

export default function App() {
  const [profile, setProfile] = useState('Connecting…')
  const [draft, setDraft] = useState<Draft>()
  const [patch, setPatch] = useState<Patch>()
  const [evaluation, setEvaluation] = useState<Evaluation>()
  const [question, setQuestion] = useState<Question>()
  const [answer, setAnswer] = useState('')
  const [task, setTask] = useState('')
  const [messages, setMessages] = useState<TranscriptMessage[]>([])
  const [preview, setPreview] = useState<Preview>()
  const [reason, setReason] = useState('')
  const [release, setRelease] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void http.json<{profile: string}>('health').then(h => setProfile(h.profile + ' host'))
      .catch(() => setProfile('Host offline'))
  }, [])
  const { events } = useTaskStream(task, setError)

  async function act(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function open() {
    const opened = await write<Draft>('drafts', {})
    setDraft(opened); setQuestion(undefined); setPatch(undefined); setPreview(undefined)
    setTask(''); setAnswer(''); setMessages([]); setEvaluation(undefined); setRelease(''); setReason('')
  }
  async function synthesize() {
    if (!draft) return
    const candidate = await write<{bundle: Bundle}>('verbs/prompt.synthesize_candidate', {bundle:draft.bundle})
    const path = 'drafts/' + draft.draft_id
    const updated = await write<Draft>(path, { ...candidate, base_revision: draft.base_revision,
      expected_draft_revision: draft.draft_revision }, 'PATCH')
    setDraft(updated); setEvaluation(undefined); setPreview(undefined)
    setPatch(await http.json<Patch>(path + '/diff'))
  }
  function receive(result: Result) {
    setTask(result.receipt.task_id)
    setEvaluation(result.evaluation)
    if (result.intervention_id && result.prompt && result.target_revision) {
      setQuestion({intervention_id: result.intervention_id, prompt: result.prompt, target_revision: result.target_revision})
      setMessages([{id:result.intervention_id, role:'Studio',content:result.prompt}])
    } else setQuestion(undefined)
  }
  async function evaluate() {
    setPreview(undefined)
    receive(await write<Result>('evals', { draft_id: draft!.draft_id, ask: true }))
  }
  async function respond(value: string) {
    if (!question) return
    const result = await write<Result>('interventions/' + question.intervention_id + '/respond',
      { target_revision: question.target_revision, response: value.trim() }, 'POST', 'reviewer')
    setMessages(old => [...old,{id:'answer-'+question.intervention_id, role:'Reviewer',content:value}])
    setAnswer(''); receive(result)
  }
  async function inspect() {
    const p = await write<Preview>('releases/preview', {draft_id:draft!.draft_id,eval_run_id:evaluation!.eval_run_id})
    setPreview(p); setPatch(p.patch)
  }
  async function publish() {
    const r = await write<{release_id:string}>('releases/publish', {preview_id:preview!.preview_id,reason},'POST','reviewer')
    setRelease(r.release_id); setPreview(undefined)
  }
  const locked = busy || !!question || !!release
  return <WorkspaceShell preset="studio" titleBar={<Inline as="header" justify="between" gap="gap" className="identity">
    <strong>Prompt Studio</strong><StatusBadge status={profile === 'Host offline' ? 'danger' : 'info'} label={profile} />
  </Inline>}>
    <Stack as="article" padding="inset" gap="inset"><h1>Support summary</h1>
      <ActionBar justify="start" gap="gap">
        <Button disabled={busy || !!question} onClick={() => act(open)}>{draft ? 'Open new draft' : 'Open draft'}</Button>
        {draft && <><Button disabled={locked} onClick={() => act(synthesize)}>Synthesize candidate</Button>
          <Button variant="primary" disabled={locked} onClick={() => act(evaluate)}>Evaluate draft</Button></>}
      </ActionBar>
      {draft && <StatusBadge status="neutral" label={'Draft revision ' + draft.draft_revision} />}
      {error && <ErrorCard title="Unable to complete request" detail={error} />}
      {patch && <Stack as="section" gap="inset">
        <Divider />
        <UnifiedDiffBlock {...patch}/></Stack>}
      {task && <Stack as="section" gap="inset">
        <Divider />
        <h2>Task events</h2><EventList events={events} label="Evaluation events"/></Stack>}
      {!!messages.length && <Stack as="section" gap="inset">
        <Divider />
        <h2>Review conversation</h2><Transcript messages={messages}/>
        {question && <ChatComposer label="Reviewer answer" value={answer} onValueChange={setAnswer}
          onSend={value => act(() => respond(value))} disabled={busy} placeholder="continue"/>}</Stack>}
      {evaluation && <Evidence evaluation={evaluation} canPreview={!preview && !release}
        busy={busy} inspect={() => act(inspect)} />}
      {preview && <Approval preview={preview} busy={busy} reason={reason} setReason={setReason}
        approve={() => act(publish)} />}
      {release && <output>Published {release}</output>}
      <EvolutionPanel />
    </Stack></WorkspaceShell>
}
