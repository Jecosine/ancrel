import { useEffect, useMemo, useState } from 'react'
import { Disclosure, ErrorCard } from '@ancrel/ui'
import {
  ModelPicker,
  ModelRoleMatrix,
  ProviderManager,
  type BindDraft,
  type DraftAccess,
  type ModelProviderTransport,
  type ProviderConfig,
  type RoleBindings,
  type ModelSelection,
  type ModelDescriptor,
  type ProbeError,
} from '@ancrel/workspace/model'

class CatalogAuthError extends Error {
  readonly error: ProbeError = { code: 'auth', message: 'Credentials rejected' }
}

function authFailure(value: unknown) {
  if (!value || typeof value !== 'object' || !('status' in value) || value.status !== 'error') return false
  const detail = 'error' in value && value.error
  return (
    detail &&
    typeof detail === 'object' &&
    'code' in detail &&
    detail.code === 'auth' &&
    'message' in detail &&
    typeof detail.message === 'string'
  )
}

async function request<T>(path: string, signal: AbortSignal, body?: object, method = 'POST'): Promise<T> {
  const response = await fetch('/api/v1/providers' + path, {
    method: body ? method : 'GET',
    signal,
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Actor': 'agent' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    if (
      response.status === 401 ||
      response.status === 403 ||
      (response.status === 422 && authFailure(await response.json().catch(() => null)))
    ) {
      throw new CatalogAuthError()
    }
    throw Error('Provider request rejected')
  }
  return response.json()
}

function envelope(config: ProviderConfig, access?: DraftAccess) {
  const edit = access?.key
  return { config, action: edit?.action ?? 'keep', ...(edit?.action === 'replace' ? { key: edit.read() } : {}) }
}
const transport: ModelProviderTransport = {
  listProviders: (signal) => request('', signal),
  listModels: (p, signal) => request('/' + encodeURIComponent(p.id) + '/models', signal, {}),
  probeProvider: (p, signal) => request('/' + encodeURIComponent(p.id) + '/probe', signal, {}),
  saveProvider: (p, signal) => request('/' + encodeURIComponent(p.id), signal, envelope(p), 'PUT'),
}
const bindDraft: BindDraft = (access) => ({
  ...transport,
  probeProvider: (p, signal) =>
    p.id === 'offline' ? transport.probeProvider(p, signal) : request('/probe', signal, envelope(p, access)),
  saveProvider: (p, signal) => request('/' + encodeURIComponent(p.id), signal, envelope(p, access), 'PUT'),
})
type Strategy = { locked: boolean; choices: ModelSelection[] }

export function useStrategy() {
  const [strategy, setStrategy] = useState<Strategy>()
  const [failed, fail] = useState(false)
  const [version, bump] = useState(0)
  const [denied, setDenied] = useState(new Set<string>())
  const catalog = useMemo<ModelProviderTransport>(
    () => ({
      ...transport,
      async listModels(config, signal) {
        try {
          const result = await transport.listModels(config, signal)
          if (!signal.aborted)
            setDenied((old) => {
              if (!old.has(config.id)) return old
              const next = new Set(old)
              next.delete(config.id)
              return next
            })
          return result
        } catch (cause) {
          if (!signal.aborted && cause instanceof CatalogAuthError) setDenied((old) => new Set(old).add(config.id))
          throw cause
        }
      },
    }),
    [],
  )
  const [selected, assign] = useState<RoleBindings>()
  useEffect(() => {
    const work = new AbortController()
    request<Strategy>('/strategy', work.signal)
      .then((data) => {
        if (
          typeof data.locked !== 'boolean' ||
          !Array.isArray(data.choices) ||
          !data.choices.length ||
          data.choices.some((m) => typeof m?.modelId !== 'string' || typeof m?.providerId !== 'string')
        )
          throw Error('Invalid strategy')
        if (!work.signal.aborted) setStrategy(data)
      })
      .catch(() => {
        if (!work.signal.aborted) fail(true)
      })
    return () => work.abort()
  }, [version])
  const bindings = strategy && (selected ?? { roles: { strategy: strategy.choices[0] } })
  const locked = strategy?.locked
  const current = bindings?.roles.strategy
  function allowed(providerId: string, modelId: string) {
    return (
      !denied.has(providerId) &&
      strategy?.choices.some((m) => m.providerId === providerId && m.modelId === modelId)
    )
  }
  function unavailable(m: ModelDescriptor) {
    return allowed(m.providerId, m.id) ? undefined : 'The host does not permit runs with this model'
  }
  function reload() {
    setStrategy(undefined)
    fail(false)
    bump((v) => v + 1)
  }
  return {
    catalog,
    bindings,
    locked,
    assign,
    unavailable,
    reload,
    version,
    failed,
    runnable: !!current && allowed(current.providerId, current.modelId),
  }
}

export function ProviderSettings({ settings }: { settings: ReturnType<typeof useStrategy> }) {
  const { bindings, locked, assign, unavailable, reload, version, runnable } = settings
  const [providers, set] = useState<readonly ProviderConfig[]>([])
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (locked !== false) return
    const work = new AbortController()
    transport.listProviders!(work.signal)
      .then(set)
      .catch(() => {
        if (!work.signal.aborted) fail(true)
      })
    return () => work.abort()
  }, [locked])
  if (settings.failed) return <ErrorCard title="Strategy unavailable" detail="Check the Prompt Studio host." />
  if (!bindings) return <p role="status">Loading strategy…</p>
  if (locked)
    return (
      <p>
        Strategy · {bindings.roles.strategy.providerId} / {bindings.roles.strategy.modelId} · Locked by host
      </p>
    )
  if (failed) return <ErrorCard title="Provider registry unavailable" detail="Check the Prompt Studio host." />
  const enabled = providers.filter((p) => p.id === 'offline' || p.secretState === 'configured-masked')
  return (
    <>
      <Disclosure summary="Manage providers">
        <p>The host controls the Enabled checkboxes. The offline provider is read-only.</p>
        <ProviderManager
          providers={providers}
          transport={transport}
          bindDraft={bindDraft}
          bindings={bindings}
          allowAdd={false}
          readOnlyIds={['offline']}
          fixedProfile
          onSaved={(p) => {
            set(providers.map((old) => (old.id === p.id ? p : old)))
            reload()
          }}
        />
      </Disclosure>
      <p>
        Only the offline model and the host-approved gateway model can run. Gateway runs require a key and
        configured pricing.
      </p>
      <ModelRoleMatrix
        validate={(_, model) => unavailable(model)}
        roles={[{ id: 'strategy', label: 'Strategy', required: true }]}
        value={bindings}
        onChange={assign}
        providers={enabled}
        transport={settings.catalog}
        draftVersion={version}
        parameters={(m) =>
          m.providerId === 'gateway' ? { temperature: { min: 0, max: 2 }, maxOutputTokens: 2048 } : {}
        }
      />
      {!runnable && (
        <p role="status">Check credentials or choose an authorized model before running or comparing.</p>
      )}
      {bindings.roles.strategy.providerId === 'gateway' && (
        <strong>Runs use the configured gateway and may incur charges.</strong>
      )}
      <Disclosure summary="Quick model switch">
        <ModelPicker
          label="Strategy"
          unavailable={unavailable}
          trigger="pill"
          transport={settings.catalog}
          providers={enabled}
          draftVersion={version}
          value={bindings.roles.strategy}
          onChange={(strategy) => assign({ roles: { strategy } })}
        />
      </Disclosure>
    </>
  )
}
