import type { ProviderConfig, ProviderKind } from './contract.js'

const kinds: Record<ProviderKind, string> = {
  'openai-compatible': 'OpenAI-compatible',
  'local-openai': 'Local OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  'acp-agent': 'ACP Agent',
  custom: 'Custom',
}
const modes: Record<ProviderConfig['mode'], string> = {
  'backend-proxy': 'Server proxy',
  'local-daemon': 'Local daemon',
  'browser-direct': 'Browser direct',
}
export const kindLabel = (kind: ProviderKind) => kinds[kind] ?? kind
export const modeLabel = (mode: ProviderConfig['mode']) => modes[mode] ?? mode
export function secretLabel(p: Pick<ProviderConfig, 'secretState' | 'secretHint'>) {
  if (p.secretState === 'configured-masked') return p.secretHint ? 'Key ' + p.secretHint : 'Key set'
  return p.secretState === 'inline-ephemeral' ? 'Session key' : 'No key set'
}
export function contextLabel(tokens?: number) {
  if (!tokens || tokens < 1) return undefined
  if (tokens >= 1_000_000) return +(tokens / 1_000_000).toFixed(1) + 'M'
  return tokens >= 1000 ? Math.round(tokens / 1000) + 'k' : String(tokens)
}
export function utcTime(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(+d) ? iso : d.toISOString().slice(11, 19) + ' UTC'
}
