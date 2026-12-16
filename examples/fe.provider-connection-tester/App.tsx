import { useMemo, useState } from 'react'
import { Button, ChipBar, Divider, Inline, Stack } from '@ancrel/ui'
import {
  ProviderConnectionTester,
  type ProviderConfig,
  type ModelProviderTransport,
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
    }),
    [state],
  )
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
      <ProviderConnectionTester
        config={state === 'ACP' ? agent : cloud}
        transport={transport}
        draftVersion={state}
        smoke={{ providerId: state === 'ACP' ? 'desk' : 'cloud', modelId: 'Atlas' }}
      />
    </Stack>
  )
}
