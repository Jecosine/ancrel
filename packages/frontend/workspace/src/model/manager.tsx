import * as React from 'react'
import { Button, ChipBar, Checkbox, Dialog, EmptyState, LoadingState } from '@ancrel/ui'
import type { FinalProbe, ProviderConfig, RoleBindings } from './contract.js'
import { ProviderConfigForm, newProvider, type ProviderConfigFormProps } from './form.js'
import { useMobile } from './overlay.js'
import { ProbeBadge } from './tester.js'
import { kindLabel, modeLabel, secretLabel } from './labels.js'

export interface ProviderManagerProps extends Omit<ProviderConfigFormProps, 'config' | 'onProbe'> {
  providers?: readonly ProviderConfig[]
  bindings?: RoleBindings
  disabledIds?: readonly string[]
  onEnabledChange?(id: string, enabled: boolean): void
  onRemove?(id: string): void
  fixedProfile?: boolean
  allowAdd?: boolean
  readOnlyIds?: readonly string[]
  roleLabels?: Readonly<Record<string, string>>
}
export function ProviderManager({
  providers,
  bindings,
  disabledIds = [],
  onEnabledChange,
  onRemove,
  onSaved,
  fixedProfile = false,
  allowAdd = true,
  readOnlyIds = [],
  roleLabels,
  ...form
}: ProviderManagerProps) {
  const { transport } = form
  const [items, set] = React.useState<readonly ProviderConfig[]>()
  const [active, edit] = React.useState<string>()
  const [draft, create] = React.useState<ProviderConfig>()
  const [filter, select] = React.useState('All')
  const [attempt, retry] = React.useState(0)
  const [failed, fail] = React.useState(false)
  const [results, record] = React.useState(new Map<string, FinalProbe>())
  const [impact, guard] = React.useState<{ config: ProviderConfig; action: 'Remove' | 'Disable' }>()
  const mobile = useMobile()
  React.useEffect(() => {
    if (providers || !transport.listProviders) return
    fail(false)
    const work = new AbortController()
    transport
      .listProviders(work.signal)
      .then((list) => {
        if (!work.signal.aborted) set(list)
      })
      .catch(() => {
        if (!work.signal.aborted) fail(true)
      })
    return () => work.abort()
  }, [providers, transport, attempt])
  const list = providers ?? items ?? []
  const current = draft ?? list.find((p) => p.id === active)
  const roles = Object.entries(bindings?.roles ?? {})
    .filter(([, m]) => m.providerId === impact?.config.id)
    .map(([name]) => name)
  const writable = !!transport.saveProvider
  const locked = (p: ProviderConfig) => !writable || readOnlyIds.includes(p.id)
  const visible = list.filter(
    (p) => !mobile || filter === 'All' || (filter === 'Disabled') === disabledIds.includes(p.id),
  )
  return (
    <div className="ac-Models ac-ModelManager" data-ac-touch="auto" data-detail={!!current}>
      {(!mobile || !current) && (
        <div className="ac-Models">
          <div className="ac-ModelActions">
            <strong>Providers</strong>
            {writable && allowAdd && (
              <Button
                onClick={() => {
                  edit(undefined)
                  create(newProvider(form.kinds?.[0] ?? 'openai-compatible', crypto.randomUUID()))
                }}
              >
                Add provider
              </Button>
            )}
          </div>
          {mobile && (
            <ChipBar aria-label="Providers">
              {['All', 'Enabled', 'Disabled'].map((v) => (
                <Button
                  key={v}
                  size="sm"
                  className="ac-ModelChip"
                  variant="ghost"
                  aria-pressed={filter === v}
                  onClick={() => select(v)}
                >
                  {v}
                </Button>
              ))}
            </ChipBar>
          )}
          {!providers && !items && transport.listProviders && !failed ? (
            <LoadingState label="Loading providers" />
          ) : (
            !visible.length && (
              <>
                <EmptyState title={failed ? 'Unable to load providers' : 'No providers'} />
                {failed && <Button onClick={() => retry((n) => n + 1)}>Retry</Button>}
              </>
            )
          )}
          {visible.map((p) => (
            <div key={p.id} className="ac-Models ac-ModelPanel" data-selected={current?.id === p.id}>
              <div className="ac-ModelActions">
                <strong>{p.label}</strong>
                <ProbeBadge result={results.get(JSON.stringify(p))} />
              </div>
              <span className="ac-ModelMeta">
                {kindLabel(p.kind)} · {modeLabel(p.mode)} · {secretLabel(p)}
              </span>
              <div className="ac-ModelActions">
                <Checkbox
                  label="Enabled"
                  aria-label={'Enable ' + p.label}
                  checked={!disabledIds.includes(p.id)}
                  disabled={!onEnabledChange || locked(p)}
                  onCheckedChange={(v) =>
                    v ? onEnabledChange?.(p.id, true) : guard({ config: p, action: 'Disable' })
                  }
                />
                <Button
                  size="sm"
                  onClick={() => {
                    create(undefined)
                    edit(p.id)
                  }}
                  aria-label={(locked(p) ? 'View ' : 'Edit ') + p.label}
                >
                  {locked(p) ? 'View' : 'Edit'}
                </Button>
                {onRemove && !locked(p) && (
                  <Button
                    size="sm"
                    className="ac-ModelRemove"
                    onClick={() => guard({ config: p, action: 'Remove' })}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {current && (
        <div className="ac-Models ac-ModelPanel">
          <div className="ac-ModelActions">
            {mobile && (
              <Button
                size="sm"
                onClick={() => {
                  edit(undefined)
                  create(undefined)
                }}
              >
                ← Providers
              </Button>
            )}
            <strong>{draft ? 'New provider' : current.label}</strong>
          </div>
          <ProviderConfigForm
            {...form}
            config={current}
            kinds={fixedProfile ? [current.kind] : form.kinds}
            modes={fixedProfile ? [current.mode] : form.modes}
            fixedApi={fixedProfile}
            transport={locked(current) ? { ...transport, saveProvider: undefined } : transport}
            onProbe={(result) => record(new Map(results).set(JSON.stringify(current), result))}
            onSaved={(next) => {
              if (!providers) set([...list.filter((p) => p.id !== next.id), next])
              record(new Map([...results].filter(([key]) => key !== JSON.stringify(next))))
              edit(next.id)
              create(undefined)
              onSaved?.(next)
            }}
          />
        </div>
      )}
      <Dialog
        open={!!impact}
        title={impact?.action + ' ' + impact?.config.label + '?'}
        onOpenChange={() => guard(undefined)}
        footer={
          <div className="ac-ModelFooter">
            <Button onClick={() => guard(undefined)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (impact?.action === 'Disable') onEnabledChange?.(impact.config.id, false)
                if (impact?.action === 'Remove') {
                  onRemove?.(impact.config.id)
                  if (!providers) set(list.filter((p) => p.id !== impact.config.id))
                }
                guard(undefined)
              }}
            >
              {impact?.action} provider
            </Button>
          </div>
        }
      >
        {roles.length ? 'These roles will need a replacement model:' : 'No roles use this provider.'}
        {!!roles.length && (
          <ul>
            {roles.map((r) => (
              <li key={r}>{roleLabels?.[r] ?? r}</li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  )
}
