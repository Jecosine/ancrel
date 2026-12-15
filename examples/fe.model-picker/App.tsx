import { useMemo, useState } from 'react'
import { Button, ChipBar } from '@ancrel/ui'
import {
  ModelPicker,
  type ProviderConfig,
  type ModelProviderTransport,
  type ModelSelection,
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

export default function App({ scenario = 'Cloud' }: { scenario?: string } = {}) {
  const [state, set] = useState(scenario)
  const transport = useMemo<ModelProviderTransport>(
    () => ({
      async listModels(p) {
        if (state === 'Custom ID') return { providerId: p.id, discovery: 'unsupported', models: [] }
        const ids = p.id === 'desk' ? ['team/claude-sonnet', 'vendor/reasoning-pro'] : ['Atlas', 'Swift', 'Vision']
        return {
          providerId: p.id,
          discovery: 'complete',
          models: ids.map((id, index) => ({
            id,
            label: id,
            providerId: p.id,
            source: 'remote',
            group: 'General',
            maxOutputTokens: 4096,
            contextWindow: [200_000, 128_000, 1_000_000][index],
            capabilities: { tools: index === 0, reasoning: index === 0, vision: index === 2, streaming: true },
          })),
        }
      },
      async probeProvider() {
        return { status: 'ok', auth: 'not-required' }
      },
    }),
    [state],
  )
  const [value, choose] = useState<ModelSelection>({ providerId: 'cloud', modelId: 'Atlas' })
  return (
    <div className="ac-Models">
      <div className="ac-ModelScenario">
        <span className="ac-ModelScenarioLabel">Scenario</span>
        <ChipBar aria-label="Scenario">
          {['Cloud', 'ACP', 'Custom ID'].map((value) => (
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
      </div>
      <ModelPicker
        trigger="pill"
        providers={state === 'ACP' ? [agent] : [cloud]}
        transport={transport}
        value={value}
        onChange={choose}
      />
    </div>
  )
}
