import { useMemo, useState } from 'react'
import { Button, ChipBar, Divider, Inline, Stack } from '@ancrel/ui'
import {
  ProviderManager,
  type ProviderConfig,
  type ModelProviderTransport,
  type BindDraft,
} from '@ancrel/workspace/model'
import '@ancrel/workspace/model/styles.css'

const cloud: ProviderConfig = {
  id: 'cloud',
  label: 'Cloud',
  kind: 'openai-compatible',
  api: 'chat-completions',
  mode: 'backend-proxy',
  baseUrl: 'https://gateway.example/team/v1',
  secretState: 'configured-masked',
  secretHint: 'sk-...9f2a',
}
const agent: ProviderConfig = {
  id: 'desk',
  label: 'Desktop agent',
  kind: 'acp-agent',
  mode: 'local-daemon',
  bindingId: 'desk',
  secretState: 'unconfigured',
}

export default function App({ scenario = 'Connected' }: { scenario?: string } = {}) {
  const [state, set] = useState(scenario)
  const transport = useMemo<ModelProviderTransport>(
    () => ({
      async listModels(p) {
        return { providerId: p.id, discovery: 'unsupported', models: [] }
      },
      async probeProvider() {
        await new Promise((resolve) => setTimeout(resolve, 250))
        const code =
          state === '401' ? 'auth' : state === 'CORS' ? 'cors' : state === 'HTML 200' ? 'protocol' : undefined
        // The tester displays its own guidance for each code.
        if (code) return { status: 'error', error: { code, message: 'Check settings' } }
        return {
          status: 'ok',
          scope: 'catalog',
          modelCount: 3,
          auth: state === 'Unverified' ? 'unverified' : state === 'ACP' ? 'not-required' : 'verified',
        }
      },
      async saveProvider(p) {
        return p
      },
    }),
    [state],
  )
  const bindDraft: BindDraft = (access) => ({
    ...transport,
    async saveProvider(p) {
      // This demo discards the value. In production send access.key.read()
      // once in the private request body to your backend on save or test.
      if (access.key.action === 'replace') access.key.read()
      if (access.key.action === 'keep') return p
      const config = { ...p, secretHint: undefined }
      delete config.secretHint
      if (access.key.action === 'clear') return { ...config, secretState: 'unconfigured' }
      if (config.mode === 'browser-direct') return { ...config, secretState: 'inline-ephemeral' }
      return { ...config, secretState: 'configured-masked', secretHint: '...xxxx' }
    },
  })
  const [providers, save] = useState<ProviderConfig[]>([cloud, agent])
  const [disabled, disable] = useState<string[]>([])
  return (
    <Stack gap="gap">
      <Inline wrap={false} gap="snug">
        <span>Scenario</span>
        <ChipBar aria-label="Scenario">
          {['Connected', '401', 'CORS', 'HTML 200', 'Unverified', 'ACP'].map((value) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              className="ac-ModelChip"
              aria-pressed={state === value}
              onClick={() => set(value)}
            >
              {value}
            </Button>
          ))}
        </ChipBar>
      </Inline>
      <Divider />
      <ProviderManager
        key={state}
        providers={state === 'ACP' ? providers.filter((p) => p.id === 'desk') : providers}
        transport={transport}
        bindDraft={bindDraft}
        roleLabels={{ writer: 'Writer' }}
        bindings={{ roles: { writer: { providerId: 'cloud', modelId: 'Atlas' } } }}
        disabledIds={disabled}
        onEnabledChange={(id, v) => disable(v ? disabled.filter((n) => n !== id) : [...disabled, id])}
        onSaved={(p) => save([...providers.filter((v) => v.id !== p.id), p])}
        onRemove={(id) => save(providers.filter((p) => p.id !== id))}
      />
    </Stack>
  )
}
