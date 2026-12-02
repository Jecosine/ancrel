import { useEffect, useState } from 'react'
import { createHttpClient, subscribe } from '@ancrel/client-core'
import { Button } from '@ancrel/ui'
import { ChatComposer, DataTable, WorkspaceShell } from '@ancrel/workspace'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'
import { EventList, Transcript, type EventRecord, type TranscriptMessage } from '@ancrel/workspace/transcript'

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

export default function App() {
  const [profile, setProfile] = useState('Connecting…')
  const [draft, setDraft] = useState<Draft>()
  const [patch, setPatch] = useState<Patch>()
  const [evaluation, setEvaluation] = useState<Evaluation>()
  const [question, setQuestion] = useState<Question>()
  const [answer, setAnswer] = useState('')
  const [task, setTask] = useState('')
  const [events, setEvents] = useState<EventRecord[]>([])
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
  useEffect(() => {
    if (!task) return
    const abort = new AbortController()
    setEvents([])
    void (async () => {
      for await (const frame of subscribe({ url: location.origin + '/api/v1/tasks/' + task + '/events',
        signal: abort.signal, commitCursor: 'on-dispatch', isTerminal: f => f.event === 'terminal',
        onUnexpectedEof: 'reconnect' })) {
        if (frame.event === 'heartbeat') continue
        const e = JSON.parse(frame.data)
        const record = { seq: e.seq, kind: e.type, runId: e.run_id,
          text: e.payload.prompt || e.payload.verdict || e.payload.status || e.payload.response }
        setEvents(old => old.some(item => item.seq === record.seq) ? old : [...old, record])
      }
    })().catch(e => { if (!abort.signal.aborted) setError(String(e)) })
    return () => abort.abort()
  }, [task])
  async function act(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function open() {
    const opened = await write<Draft>('drafts', {})
    setDraft(opened); setQuestion(undefined); setPatch(undefined); setPreview(undefined)
    setTask(''); setEvents([]); setMessages([]); setEvaluation(undefined); setRelease(''); setReason('')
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
  return <WorkspaceShell titleBar={<header>Prompt Studio <small>{profile}</small></header>}>
    <article><h1>Support summary</h1>
      <div className="actions">
        <Button disabled={busy || !!question} onClick={() => act(open)}>{draft ? 'Open new draft' : 'Open draft'}</Button>
        {draft && <><Button disabled={locked} onClick={() => act(synthesize)}>Synthesize candidate</Button>
          <Button variant="primary" disabled={locked} onClick={() => act(evaluate)}>Evaluate draft</Button></>}
      </div>
      {draft && <small>Draft revision {draft.draft_revision}</small>}
      {error && <p role="alert" className="error">{error}</p>}
      {patch && <section><UnifiedDiffBlock {...patch}/></section>}
      {task && <section><h2>Task events</h2><EventList events={events} label="Evaluation events"/></section>}
      {!!messages.length && <section><h2>Review conversation</h2><Transcript messages={messages}/>
        {question && <ChatComposer label="Reviewer answer" value={answer} onValueChange={setAnswer}
          onSend={value => act(() => respond(value))} disabled={busy} placeholder="continue"/>}</section>}
      {evaluation && <section><h2>Evidence · {evaluation.verdict}</h2>
        <DataTable label="Support-summary evidence" rowKey={row => row.case_id} rows={evaluation.outcomes}
          columns={[{id:'case',header:'Case',cell:r => r.case_id},{id:'result',header:'Verdict',cell:r => r.verdict},
            {id:'issues',header:'Violations',cell:r => r.violations.join(', ') || '—'}]}/>
        {!preview && !release && <div className="actions"><Button disabled={busy} onClick={() => act(inspect)}>Preview release</Button></div>}
      </section>}
      {preview && <section><h2>Publish to {preview.target_uri}</h2><label>Approval reason
        <input value={reason} onChange={e => setReason(e.target.value)}/></label>
        <div className="actions"><Button disabled={busy || !reason.trim()} onClick={() => act(publish)}>Approve and publish</Button></div>
      </section>}
      {release && <output>Published {release}</output>}
    </article></WorkspaceShell>
}
