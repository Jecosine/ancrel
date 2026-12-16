import { useMemo, useState } from 'react'
import { Button, ChipBar, Divider, Inline, Stack } from '@ancrel/ui'
import {
  ModelRoleMatrix,
  type ProviderConfig,
  type ModelProviderTransport,
  type RoleBindings,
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
  const [value, assign] = useState<RoleBindings>({
    roles: {
      writer: { providerId: 'cloud', modelId: 'Atlas', params: { temperature: 0 } },
      reviewer: { providerId: 'desk', modelId: 'team/claude-sonnet' },
    },
  })
  return (
    <Stack gap="gap">
      <Inline wrap={false} gap="snug">
        <span>Scenario</span>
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
      </Inline>
      <Divider />
      <ModelRoleMatrix
        providers={state === 'ACP' ? [agent] : [cloud, agent]}
        transport={transport}
        value={value}
        onChange={assign}
        roles={[
          { id: 'writer', label: 'Writer', required: true, requiredCapabilities: ['tools'] },
          { id: 'reviewer', label: 'Reviewer', distinctFrom: 'writer' },
        ]}
        parameters={(m) => ({
          temperature: { min: 0, max: 2 },
          maxOutputTokens: m.maxOutputTokens,
          reasoningEffort: m.capabilities.reasoning ? ['low', 'medium', 'high'] : undefined,
        })}
      />
    </Stack>
  )
}
