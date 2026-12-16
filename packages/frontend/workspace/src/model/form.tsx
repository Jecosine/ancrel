import * as React from 'react'
import { ActionBar, Button, Dialog, Disclosure, Field, FieldGroup, Inline, Select, Stack, Surface, TextInput } from '@ancrel/ui'
import type {
  BindDraft,
  FinalProbe,
  ModelProviderTransport,
  ProviderConfig,
  ProviderKind,
  SecretEdit,
} from './contract.js'
import { normalizeProviderEndpoint, publicEndpoint, unsafeEndpoint, validModelId } from './endpoint.js'
import { ProviderConnectionTester } from './tester.js'
import { kindLabel, modeLabel, secretLabel } from './labels.js'

const templates = {
  'openai-compatible': 'OpenAI compatible',
  'local-openai': 'Local OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  'acp-agent': 'ACP agent',
  custom: 'Custom binding',
}
export function newProvider(kind: ProviderKind, id: string): ProviderConfig {
  const common = { id, label: templates[kind], secretState: 'unconfigured' as const }
  if (kind === 'acp-agent' || kind === 'custom') return { ...common, kind, mode: 'local-daemon', bindingId: '' }
  const base = { ...common, mode: 'backend-proxy' as const }
  if (kind === 'anthropic' || kind === 'gemini')
    return {
      ...base,
      kind,
      baseUrl:
        kind === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta' : 'https://api.anthropic.com/v1',
    }
  return {
    ...base,
    kind,
    api: 'chat-completions',
    baseUrl: kind === 'local-openai' ? 'http://localhost:11434/v1' : 'https://api.openai.com/v1',
  }
}
export interface ProviderConfigFormProps {
  config: ProviderConfig
  transport: ModelProviderTransport
  bindDraft?: BindDraft
  headerAllowlist?: readonly string[]
  onSaved?(next: ProviderConfig): void
  onProbe?(next: FinalProbe): void
  fixedApi?: boolean
  kinds?: readonly ProviderKind[]
  modes?: readonly ProviderConfig['mode'][]
}

export function ProviderConfigForm(props: ProviderConfigFormProps) {
  const config = publicEndpoint(props.config)
  return <Form key={JSON.stringify(config)} {...props} config={config} rejected={config !== props.config} />
}
type Edit = SecretEdit['action']
function edit(action: Edit, node: HTMLInputElement | null, valid: () => boolean): SecretEdit {
  if (action !== 'replace') return { action }
  let used = false
  return {
    action,
    read() {
      if (used || !valid() || !node?.isConnected || !node.value) throw Error('Edit expired')
      used = true
      return node.value
    },
  }
}

function Form({
  config,
  rejected,
  transport,
  bindDraft,
  headerAllowlist = [],
  onSaved,
  onProbe,
  fixedApi,
  kinds = Object.keys(templates) as ProviderKind[],
  modes,
}: ProviderConfigFormProps & { rejected: boolean }) {
  const [unsafe, reject] = React.useState(rejected)
  const [initial, saved] = React.useState(config)
  const [draft, set] = React.useState(config)
  const [action, choose] = React.useState<Edit>('keep')
  const [warning, ask] = React.useState(false)
  const [busy, loading] = React.useState(false)
  const [outcome, notify] = React.useState<'saved' | 'failed'>()
  const [version, bump] = React.useState(0)
  const [reset, clear] = React.useState(0)
  const [filled, mark] = React.useState(false)
  const [edits, headers] = React.useState(new Map<string, Edit>())
  const password = React.useRef<HTMLInputElement>(null)
  const nodes = React.useRef(new Map<string, HTMLInputElement>())
  const endpoint = React.useRef<HTMLInputElement>(null)
  const pending = React.useRef<AbortController | null>(null)
  const generation = React.useRef(0)
  const readonly = !transport.saveProvider
  const preview = normalizeProviderEndpoint(draft)
  const http = draft.baseUrl !== undefined
  const names = http
    ? [...new Set(headerAllowlist)]
        .filter(
          (n) =>
            /^[a-z][a-z0-9-]{0,63}$/.test(n) &&
            ![
              'authorization',
              'x-api-key',
              'cookie',
              'x-goog-api-key',
              'proxy-authorization',
              'host',
              'content-length',
              'connection',
              'transfer-encoding',
              'upgrade',
            ].includes(n),
        )
        .slice(0, 16)
    : []
  const allowed = (http ? ['backend-proxy', 'browser-direct'] : ['backend-proxy', 'local-daemon']).filter(
    (v) => !modes || modes.some((m) => m === v),
  )
  const changedTarget =
    draft.id === initial.id &&
    (draft.baseUrl !== initial.baseUrl ||
      draft.bindingId !== initial.bindingId ||
      draft.mode !== initial.mode ||
      draft.api !== initial.api)
  const needsKey = changedTarget && initial.secretState !== 'unconfigured'
  const unset = draft.secretState === 'unconfigured' && !needsKey
  const invalid =
    unsafe ||
    !validModelId(draft.label) ||
    !allowed.includes(draft.mode) ||
    (http ? !preview.baseUrl || !!preview.correction : !/^[\da-z][\w.-]{0,127}$/i.test(draft.bindingId ?? '')) ||
    (needsKey && action === 'keep') ||
    (action === 'replace' && !filled) ||
    [...edits].some(([name, edit]) => edit === 'replace' && !nodes.current.get(name)?.value)
  function touch() {
    generation.current++
    pending.current?.abort()
    loading(false)
    bump((v) => v + 1)
    notify(undefined)
  }
  React.useEffect(
    () => () => {
      generation.current++
      pending.current?.abort()
    },
    [],
  )
  function resetSecrets() {
    choose('keep')
    mark(false)
    clear((v) => v + 1)
    headers(new Map())
  }
  function changeTarget(next: ProviderConfig) {
    touch()
    resetSecrets()
    reject(false)
    const safe = { ...next, secretHint: undefined, secretState: 'unconfigured' as const }
    delete safe.headerNames
    delete safe.secretHint
    set(safe)
    if (initial.id === next.id) headers(new Map(initial.headerNames?.map((n) => [n, 'clear'] as const)))
  }
  function adapter(signal: AbortSignal) {
    if (!bindDraft) return transport
    const token = generation.current
    const valid = () => token === generation.current && !signal.aborted
    return bindDraft({
      key: edit(action, password.current, valid),
      headers: new Map([...edits].map(([name, op]) => [name, edit(op, nodes.current.get(name) ?? null, valid)])),
    })
  }
  async function save() {
    const work = new AbortController()
    pending.current = work
    loading(true)
    try {
      const result = await adapter(work.signal).saveProvider!(draft, work.signal)
      if (work.signal.aborted) return
      if (publicEndpoint(result) !== result) throw Error('Invalid provider response')
      touch()
      resetSecrets()
      saved(result)
      set(result)
      notify('saved')
      onSaved?.(result)
    } catch {
      if (!work.signal.aborted) notify('failed')
    } finally {
      if (!work.signal.aborted) {
        work.abort()
        loading(false)
      }
    }
  }
  return (
    <Stack gap="gap" className="ac-ModelForm">
      <FieldGroup columns="form" gap="gap">
        <Field label="Protocol">
          <Select
            disabled={readonly || kinds.length < 2}
            value={draft.kind}
            options={kinds.map((k) => ({ value: k, label: kindLabel(k) }))}
            onChange={(e) => {
              const next = newProvider(e.target.value as ProviderKind, crypto.randomUUID())
              if (modes && !modes.includes(next.mode) && modes.includes('backend-proxy'))
                next.mode = 'backend-proxy'
              changeTarget(next)
            }}
          />
        </Field>
        <Field label="Name" required>
          <TextInput
            value={draft.label}
            readOnly={readonly}
            onChange={(e) => {
              touch()
              set({ ...draft, label: e.target.value })
            }}
          />
        </Field>
        <Field label="Connection">
          <Select
            disabled={readonly || allowed.length < 2}
            value={draft.mode}
            options={allowed.map((value) => ({ value, label: modeLabel(value as ProviderConfig['mode']) }))}
            onChange={(e) => changeTarget({ ...draft, mode: e.target.value } as ProviderConfig)}
          />
        </Field>
        {draft.api && (
          <Field label="API">
            <Select
              disabled={readonly || fixedApi}
              value={draft.api}
              options={[
                { value: 'chat-completions', label: 'Chat completions' },
                { value: 'responses', label: 'Responses' },
              ]}
              onChange={(e) => changeTarget({ ...draft, api: e.target.value } as ProviderConfig)}
            />
          </Field>
        )}
      </FieldGroup>
      {draft.baseUrl !== undefined ? (
        <Field
          label="Base URL"
          required
          error={unsafe ? 'Remove credentials, query parameters, or fragments from Base URL' : undefined}
        >
          <TextInput
            ref={endpoint}
            readOnly={readonly}
            value={draft.baseUrl}
            autoComplete="off"
            onPaste={(e) => {
              if (readonly || !unsafeEndpoint(e.clipboardData.getData('text/plain'))) return
              e.preventDefault()
              changeTarget({ ...draft, baseUrl: '' })
              reject(true)
            }}
            onChange={(e) => {
              const blocked = unsafeEndpoint(e.currentTarget.value)
              changeTarget({ ...draft, baseUrl: blocked ? '' : e.currentTarget.value })
              reject(blocked)
            }}
          />
        </Field>
      ) : (
        <Field label="Binding ID" required>
          <TextInput
            ref={endpoint}
            readOnly={readonly}
            value={draft.bindingId}
            onChange={(e) => changeTarget({ ...draft, bindingId: e.target.value } as ProviderConfig)}
          />
        </Field>
      )}
      <Surface tone="sunken" padding="inset" radius="md" border="hairline">
        <Stack gap="tight">
          {[preview.discovery, preview.inference].map((line) => {
            const [method, ...url] = (line ?? '').split(' ')
            return /^(GET|POST)$/.test(method) && url.length ? (
              <Inline align="baseline" gap="snug" className="ac-ModelEndpoint" key={line}>
                <span className="ac-ModelMethod">{method}</span>
                <code className="ac-ModelUrl">{url.join(' ')}</code>
              </Inline>
            ) : (
              <code key={line}>{line}</code>
            )
          })}
        </Stack>
      </Surface>
      {preview.correction && (
        <Inline justify="between" align="center" wrap gap="snug">
          <span>
            {draft.baseUrl} → {preview.correction}
          </span>
          <Button
            disabled={readonly}
            onClick={() => changeTarget({ ...draft, baseUrl: preview.correction } as ProviderConfig)}
          >
            Correct URL
          </Button>
        </Inline>
      )}
      <Stack gap="snug">
        <Inline justify="between" align="center" wrap gap="snug" className="ac-ModelKey">
          <strong className="ac-ModelKeyLabel">API key</strong>
          {needsKey && action === 'keep' ? (
            <span>Target changed. Replace or clear the key.</span>
          ) : (
            <span className="ac-ModelMeta ac-ModelSecret">
              {action === 'clear' ? 'Will clear on save' : secretLabel(needsKey ? initial : draft)}
            </span>
          )}
          {bindDraft && !readonly && (
            <Inline gap="snug">
              {action === 'keep' ? (
                <>
                  <Button
                    size="sm"
                    onClick={() => {
                      touch()
                      choose('replace')
                    }}
                  >
                    {unset ? 'Set key' : 'Replace'}
                  </Button>
                  {!unset && (
                    <Button size="sm" onClick={() => ask(true)}>
                      Clear
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  onClick={() => {
                    touch()
                    choose('keep')
                    mark(false)
                  }}
                >
                  {action === 'clear' ? 'Undo' : 'Cancel'}
                </Button>
              )}
            </Inline>
          )}
        </Inline>
        {action === 'replace' && (
          <Field label="New key" required>
            <TextInput
              type="password"
              autoComplete="new-password"
              ref={password}
              onChange={(e) => {
                touch()
                mark(!!e.target.value)
              }}
            />
          </Field>
        )}
      </Stack>
      {!!names.length && !!bindDraft && !readonly && (
        <Disclosure summary="Custom headers">
          <FieldGroup gap="gap" key={reset}>
            {names.map((name) => (
              <Field
                key={name}
                label={name}
                description={draft.headerNames?.includes(name) ? 'Saved · leave blank to keep' : 'Optional'}
              >
                <TextInput
                  type="password"
                  autoComplete="new-password"
                  ref={(node) => {
                    if (node) nodes.current.set(name, node)
                    else nodes.current.delete(name)
                  }}
                  onChange={(e) => {
                    touch()
                    headers(
                      new Map(edits).set(name, e.target.value ? 'replace' : changedTarget ? 'clear' : 'keep'),
                    )
                  }}
                />
              </Field>
            ))}
          </FieldGroup>
        </Disclosure>
      )}
      <ProviderConnectionTester
        config={draft}
        draftVersion={version}
        disabled={invalid || busy || (!bindDraft && draft !== initial)}
        transport={{ ...transport, probeProvider: (p, s) => adapter(s).probeProvider(p, s) }}
        onResult={(r) => {
          if (draft === initial && action === 'keep' && !edits.size) onProbe?.(r)
        }}
        onRecover={(code) => {
          if (code === 'auth' && bindDraft && !readonly) {
            touch()
            choose('replace')
          } else endpoint.current?.focus()
        }}
      />
      {!readonly && (
        <ActionBar justify="between" divider gap="snug" padding="inset">
          <Button variant="primary" loading={busy} loadingLabel="Saving…" disabled={invalid} onClick={save}>
            {outcome === 'failed' ? 'Retry save' : 'Save provider'}
          </Button>
          <span role="status">
            {outcome === 'failed' ? 'Unable to save. Check settings.' : outcome && 'Saved'}
          </span>
        </ActionBar>
      )}
      <Dialog
        open={warning}
        title="Clear API key?"
        onOpenChange={ask}
        footer={
          <ActionBar justify="end" gap="snug">
            <Button onClick={() => ask(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                touch()
                choose('clear')
                ask(false)
              }}
            >
              Clear key
            </Button>
          </ActionBar>
        }
      >
        Saving this change may interrupt requests.
      </Dialog>
    </Stack>
  )
}
