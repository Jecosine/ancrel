import { useEffect, useState } from 'react'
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
} from '@ancrel/workspace/model'

async function request<T>(path: string, signal: AbortSignal, body?: object, method = 'POST'): Promise<T> {
  const response = await fetch('/api/v1/providers' + path, {
    method: body ? method : 'GET',
    signal,
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Actor': 'agent' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw Error('Provider request rejected')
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
export const initialBindings: RoleBindings = {
  roles: { strategy: { providerId: 'offline', modelId: 'prompt-summary-offline-v1' } },
}

export function ProviderSettings({
  bindings,
  assign,
}: {
  bindings: RoleBindings
  assign(next: RoleBindings): void
}) {
  const [providers, set] = useState<readonly ProviderConfig[]>([])
  const [failed, fail] = useState(false)
  const [version, bump] = useState(0)
  useEffect(() => {
    const work = new AbortController()
    transport.listProviders!(work.signal)
      .then(set)
      .catch(() => {
        if (!work.signal.aborted) fail(true)
      })
    return () => work.abort()
  }, [])
  if (failed) return <ErrorCard title="Provider registry unavailable" detail="Check the Prompt Studio host." />
  const enabled = providers.filter((p) => p.id === 'offline' || p.secretState === 'configured-masked')
  return (
    <>
      <Disclosure summary="Manage providers">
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
            bump((v) => v + 1)
          }}
        />
      </Disclosure>
      <ModelRoleMatrix
        roles={[{ id: 'strategy', label: 'Strategy', required: true }]}
        value={bindings}
        onChange={assign}
        providers={enabled}
        transport={transport}
        draftVersion={version}
        parameters={(m) =>
          m.providerId === 'gateway' ? { temperature: { min: 0, max: 2 }, maxOutputTokens: 2048 } : {}
        }
      />
      {bindings.roles.strategy.providerId === 'gateway' && (
        <strong>Runs use the configured gateway and may incur charges.</strong>
      )}
      <Disclosure summary="Quick model switch">
        <ModelPicker
          label="Strategy"
          trigger="pill"
          transport={transport}
          providers={enabled}
          draftVersion={version}
          value={bindings.roles.strategy}
          onChange={(strategy) => assign({ roles: { strategy } })}
        />
      </Disclosure>
    </>
  )
}
