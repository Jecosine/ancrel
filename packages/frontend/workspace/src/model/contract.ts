export type ProviderKind = 'openai-compatible' | 'anthropic' | 'gemini' | 'local-openai' | 'acp-agent' | 'custom'
export type ProviderSecretState = 'unconfigured' | 'configured-masked' | 'inline-ephemeral'
type Managed =
  | { secretState: 'configured-masked'; secretHint: string }
  | { secretState: 'unconfigured'; secretHint?: never }
type Direct = { mode: 'browser-direct'; secretState: 'unconfigured' | 'inline-ephemeral'; secretHint?: never }
type Http = { baseUrl: string; bindingId?: never; headerNames?: readonly string[] } & (
  | { kind: 'openai-compatible' | 'local-openai'; api: 'chat-completions' | 'responses' }
  | { kind: 'anthropic' | 'gemini'; api?: never }
) &
  (Direct | ({ mode: 'backend-proxy' } & Managed))
type Bound = {
  kind: 'acp-agent' | 'custom'
  mode: 'backend-proxy' | 'local-daemon'
  bindingId: string
  baseUrl?: never
  headerNames?: never
  api?: never
} & Managed
export type ProviderConfig = { id: string; label: string } & (Http | Bound)
export interface ModelCapabilities {
  reasoning?: boolean
  tools?: boolean
  vision?: boolean
  streaming?: boolean
  jsonOutput?: boolean
  embedding?: boolean
}
export interface ModelDescriptor {
  id: string
  providerId: string
  label: string
  group?: string
  capabilities: ModelCapabilities
  contextWindow?: number
  maxOutputTokens?: number
  source: 'remote' | 'custom' | 'preset'
  deprecated?: boolean
}
export type ModelCatalog = { providerId: string } & (
  | { discovery: 'complete'; models: readonly ModelDescriptor[] }
  | { discovery: 'unsupported'; models: readonly [] }
)
export interface InferenceParams {
  reasoningEffort?: 'low' | 'medium' | 'high'
  temperature?: number
  maxOutputTokens?: number
}
export interface ModelSelection {
  providerId: string
  modelId: string
  params?: InferenceParams
}
export interface RoleBindings {
  roles: Readonly<Record<string, ModelSelection>>
}
export interface ProbeError {
  code: 'auth' | 'not_found' | 'malformed_url' | 'cors' | 'rate_limit' | 'timeout' | 'network' | 'protocol'
  message: string
  hint?: string
}
type AuthCheck = 'verified' | 'unverified' | 'not-required'
type Metrics = {
  latencyMs?: number
  modelCount?: number
  checkedAt?: string
  scope?: 'handshake' | 'catalog' | 'inference'
}
export type FinalProbe = Metrics &
  (
    | { status: 'ok'; auth?: AuthCheck; error?: never }
    | { status: 'error'; auth?: AuthCheck | 'rejected'; error: ProbeError }
  )
export type ConnectionProbeResult = { status: 'idle' | 'testing' } | FinalProbe

export interface ModelProviderTransport {
  listProviders?(signal: AbortSignal): Promise<readonly ProviderConfig[]>
  saveProvider?(config: ProviderConfig, signal: AbortSignal): Promise<ProviderConfig>
  probeProvider(
    config: ProviderConfig,
    signal: AbortSignal,
    options?: { smoke?: ModelSelection },
  ): Promise<FinalProbe>
  listModels(config: ProviderConfig, signal: AbortSignal): Promise<ModelCatalog>
}

// Private input only. Never serialize as a public record or store in component state.
export type SecretEdit = { action: 'keep' | 'clear' } | { action: 'replace'; read: () => string }
export interface DraftAccess {
  key: SecretEdit
  headers: ReadonlyMap<string, SecretEdit>
}
export type BindDraft = (access: DraftAccess) => ModelProviderTransport
