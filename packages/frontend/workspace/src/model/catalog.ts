import * as React from 'react'
import { createStaleSafeLoader } from '../data-table/loader.js'
import type {
  ModelCatalog,
  ModelDescriptor,
  ModelProviderTransport,
  ModelSelection,
  ProviderConfig,
} from './contract.js'

export function pair(m: ModelSelection | ModelDescriptor) {
  return JSON.stringify([m.providerId, 'modelId' in m ? m.modelId : m.id])
}

export interface CatalogProps {
  providers: readonly ProviderConfig[]
  transport: ModelProviderTransport
  draftVersion?: string | number
  models?: readonly ModelDescriptor[]
}
interface Snapshot {
  catalog?: ModelCatalog
  loading?: boolean
  failed?: boolean
}

function authenticationFailed(cause: unknown) {
  if (!cause || typeof cause !== 'object') return false
  if ('status' in cause && (cause.status === 401 || cause.status === 403)) return true
  const error = 'error' in cause && cause.error
  return error && typeof error === 'object' && 'code' in error && error.code === 'auth'
}

function controller(transport: ModelProviderTransport) {
  return createStaleSafeLoader((config: ProviderConfig, signal) => transport.listModels(config, signal), {
    debounceMs: 0,
  })
}

export function useCatalog({ providers, transport, draftVersion, models = [] }: CatalogProps, enabled: boolean) {
  const scope = JSON.stringify([providers, draftVersion])
  const loaders = React.useMemo(() => new Map<string, ReturnType<typeof controller>>(), [scope, transport])
  const [state, set] = React.useState({ loaders, entries: new Map<string, Snapshot>() })
  const entries = state.loaders === loaders ? state.entries : new Map<string, Snapshot>()
  const current = React.useRef(providers)
  current.current = providers
  const refresh = React.useCallback(() => {
    for (const config of current.current) {
      const id = config.id
      const loader = loaders.get(id) ?? controller(transport)
      loaders.set(id, loader)
      function update(patch: Snapshot) {
        set((old) => {
          const entries = old.loaders === loaders ? new Map(old.entries) : new Map<string, Snapshot>()
          entries.set(id, { ...entries.get(id), ...patch })
          return { loaders, entries }
        })
      }
      update({ loading: true, failed: false })
      loader
        .load(config)
        .then((catalog) => {
          if (!catalog) return
          if (
            catalog.providerId !== id ||
            catalog.models.some((m) => m.providerId !== id || m.source !== 'remote') ||
            (catalog.discovery === 'unsupported' && catalog.models.length)
          )
            throw Error()
          update({ loading: false, catalog })
        })
        .catch((error) =>
          update({
            failed: true,
            loading: false,
            ...(authenticationFailed(error) ? { catalog: undefined } : {}),
          }),
        )
    }
  }, [loaders, transport])
  React.useEffect(() => {
    if (enabled) refresh()
    return () => {
      for (const loader of loaders.values()) loader.cancel()
    }
  }, [refresh, enabled, loaders])
  const [custom, save] = React.useState({ loaders, items: new Map<string, ModelDescriptor>() })
  const items = custom.loaders === loaders ? custom.items : new Map<string, ModelDescriptor>()
  function add(m: ModelDescriptor) {
    save({ loaders, items: new Map(items).set(pair(m), m) })
  }
  const merged = new Map<string, ModelDescriptor>()
  for (const m of [...items.values(), ...models])
    if (providers.some((p) => p.id === m.providerId)) merged.set(pair(m), m)
  for (const entry of entries.values())
    for (const m of entry.catalog?.models ?? []) {
      const local = merged.get(pair(m))
      merged.set(pair(m), { ...local, ...m, capabilities: { ...local?.capabilities, ...m.capabilities } })
    }
  return { models: [...merged.values()], entries, refresh, add }
}
