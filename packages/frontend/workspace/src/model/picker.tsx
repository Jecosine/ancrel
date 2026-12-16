import * as React from 'react'
import { Badge, Button, ChipBar, IconButton, Inline, LoadingState, Select, Stack, TextInput } from '@ancrel/ui'
import type { ModelCapabilities, ModelDescriptor, ModelSelection } from './contract.js'
import { pair, useCatalog, type CatalogProps } from './catalog.js'
import { ModelOverlay, useMobile } from './overlay.js'
import { validModelId } from './endpoint.js'
import { contextLabel } from './labels.js'
import { CapabilityIcon, Check, Chevron, Refresh, Search, Star } from './icons.js'

const labels = {
  reasoning: 'Reasoning',
  tools: 'Tools',
  vision: 'Vision',
  streaming: 'Streaming',
  jsonOutput: 'JSON',
  embedding: 'Embedding',
}
type Capability = keyof ModelCapabilities
const capabilities = Object.keys(labels) as Capability[]
export interface ModelPickerProps extends CatalogProps {
  value?: ModelSelection
  onChange(next: ModelSelection, model: ModelDescriptor): void
  trigger?: 'pill' | 'field'
  label?: string
  disabled?: boolean
  requiredCapabilities?: readonly Capability[]
  pinned?: readonly ModelSelection[]
  recent?: readonly ModelSelection[]
  onPinnedChange?(next: readonly ModelSelection[]): void
  unavailable?(model: ModelDescriptor): string | undefined
}

export function ModelPicker(props: ModelPickerProps) {
  const [opened, set] = React.useState(false)
  const catalog = useCatalog(props, opened)
  return <Picker {...props} catalog={catalog} onOpen={() => set(true)} />
}

export function Picker({
  value,
  onChange,
  trigger = 'field',
  label = 'Model',
  disabled,
  providers,
  requiredCapabilities = [],
  pinned,
  recent = [],
  onPinnedChange,
  unavailable,
  catalog,
  onOpen,
}: ModelPickerProps & { catalog: ReturnType<typeof useCatalog>; onOpen?(): void }) {
  const [open, setOpen] = React.useState(false)
  const [detent, setDetent] = React.useState<'half' | 'full'>('half')
  const [query, search] = React.useState('')
  const [active, move] = React.useState('')
  const [filters, filter] = React.useState<Capability[]>([])
  const [starred, onlyStarred] = React.useState(false)
  const [stars, star] = React.useState<readonly ModelSelection[]>([])
  const [custom, target] = React.useState('')

  const mobile = useMobile()
  const composing = React.useRef(false)
  const id = React.useId()
  const { models, entries, refresh } = catalog
  const choices = models
  const selected = value && choices.find((m) => pair(m) === pair(value))
  const name = (key: string) => providers.find((p) => p.id === key)?.label ?? key
  const favorites = pinned ?? stars
  const matches = choices.filter(
    (m) =>
      [m.id, m.label, m.group, m.providerId, name(m.providerId)].some((v) =>
        v?.toLowerCase().includes(query.trim().toLowerCase()),
      ) &&
      filters.every((k) => m.capabilities[k]) &&
      (!starred || favorites.some((v) => pair(v) === pair(m))),
  )
  const byKey = new Map(matches.map((m) => [pair(m), m]))
  const sections = new Map<string, ModelDescriptor[]>()
  const seen = new Set<string>()
  function section(title: string, list: readonly (ModelDescriptor | ModelSelection)[]) {
    for (const entry of list) {
      const key = pair(entry)
      if (seen.has(key)) continue
      const model = byKey.get(key)
      if (!model) continue
      seen.add(key)
      const section = sections.get(title) ?? []
      section.push(model)
      sections.set(title, section)
    }
  }
  section('Starred', favorites)
  section('Recent', recent)
  for (const p of providers)
    section(
      p.label,
      matches.filter((m) => m.providerId === p.id),
    )
  const rows = [...sections.values()].flat()
  const positions = new Map(rows.map((row, index) => [row, index]))
  const index = Math.max(
    0,
    rows.findIndex((m) => pair(m) === active),
  )
  const focused = rows[index]
  const rowId = id + '-' + index
  // A portal may mount after the parent effect. Restore the previous control
  // after the new focus scope sets its default.
  const lastControl = React.useRef<number | null>(null)
  const controls = (node: HTMLElement) => Array.from(node.querySelectorAll<HTMLElement>('input,button,select'))
  const panel = React.useCallback((node: HTMLDivElement | null) => {
    if (!node) {
      composing.current = false
      return
    }
    const previous = lastControl.current
    if (previous !== null) {
      requestAnimationFrame(() => {
        if (node.isConnected) controls(node)[previous]?.focus()
      })
    }
  }, [])
  React.useEffect(() => {
    if (open && active) document.getElementById(rowId)?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open, rowId, mobile])
  function change(next: boolean) {
    setOpen(next)
    if (next) {
      onOpen?.()
      if (value) move(pair(value))
    } else {
      search('')
      filter([])
      onlyStarred(false)
      setDetent('half')
      lastControl.current = null
      move('')
      target('')
    }
  }
  function reason(m: ModelDescriptor) {
    const missing = requiredCapabilities.filter((k) => !m.capabilities[k])
    return m.deprecated
      ? 'No longer available'
      : missing.length
      ? 'Requires ' + missing.map((k) => labels[k]).join(', ')
      : unavailable?.(m)
  }
  function choose(m: ModelDescriptor) {
    if (reason(m)) return
    if (m.source === 'custom') catalog.add(m)
    onChange({ providerId: m.providerId, modelId: m.id }, m)
    change(false)
  }
  const busy = [...entries.values()].some((e) => e.loading)
  const providerId = providers.find((p) => p.id === custom)?.id ?? providers[0]?.id
  const candidate: ModelDescriptor = { providerId, id: query, label: query, source: 'custom', capabilities: {} }
  const duplicate = choices.some((m) => pair(m) === pair(candidate))
  const manualReason = !validModelId(query)
    ? 'Enter a model ID in search'
    : duplicate
    ? 'Already listed'
    : reason(candidate)
  const summary = selected?.label ?? value?.modelId ?? 'Choose model'
  const button = (
    <Button
      disabled={disabled}
      className={'ac-ModelTrigger ac-ModelTrigger-' + trigger}
      variant="secondary"
      size={trigger === 'pill' ? 'sm' : 'md'}
      aria-label={label + ' · ' + (value ? name(value.providerId) + ' · ' : '') + summary}
      trailingIcon={<Chevron />}
    >
      <span className="ac-ModelName">{summary}</span>
      {value?.params?.reasoningEffort && <Badge>{value.params.reasoningEffort}</Badge>}
    </Button>
  )
  return (
    <span className={'ac-ModelPicker ac-ModelPicker-' + trigger}>
      <ModelOverlay
        title="Choose model"
        mobile={mobile}
        trigger={button}
        open={open}
        change={change}
        detent={detent}
        setDetent={setDetent}
      >
        <Stack
          gap="none"
          className="ac-ModelPalette"
          ref={panel}
          onFocusCapture={(e) => {
            lastControl.current = controls(e.currentTarget).indexOf(e.target)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.stopPropagation()
          }}
        >
          <Inline wrap={false} className="ac-ModelSearch">
            <TextInput
              aria-label="Search models"
              placeholder="Search models"
              leading={<Search />}
              value={query}
              onFocus={() => setDetent('full')}
              onChange={(e) => {
                search(e.target.value)
                move('')
              }}
              onCompositionStart={() => {
                composing.current = true
              }}
              onCompositionEnd={() => {
                composing.current = false
              }}
              onKeyDown={(e) => {
                if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (focused) choose(focused)
                  return
                }
                if (!focused) return
                const next =
                  e.key === 'ArrowDown'
                    ? active && rows[index] && pair(rows[index]) === active
                      ? index + 1
                      : 0
                    : e.key === 'ArrowUp'
                    ? active
                      ? index - 1
                      : rows.length - 1
                    : active && e.key === 'Home'
                    ? 0
                    : active && e.key === 'End'
                    ? rows.length - 1
                    : null
                if (next !== null) {
                  e.preventDefault()
                  move(pair(rows[(next + rows.length) % rows.length]))
                }
              }}
            />
            <IconButton aria-label="Refresh models" size="sm" variant="ghost" icon={<Refresh />} onClick={refresh} />
          </Inline>
          <ChipBar aria-label="Filter models" className="ac-ModelFilters">
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={!starred && !filters.length}
              onClick={() => {
                onlyStarred(false)
                filter([])
              }}
            >
              All
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={starred}
              onClick={() => onlyStarred(!starred)}
            >
              Starred
            </Button>
            {capabilities.map((k) => (
              <Button
                key={k}
                size="sm"
                  variant="ghost"
                aria-pressed={filters.includes(k)}
                onClick={() => filter(filters.includes(k) ? filters.filter((v) => v !== k) : [...filters, k])}
              >
                {labels[k]}
              </Button>
            ))}
          </ChipBar>
          {providers.map((p) => {
            const entry = entries.get(p.id)
            return entry?.failed ? (
              <span key={p.id}>
                {p.label} · Refresh failed{entry.catalog ? ' · Last results' : ''}
              </span>
            ) : entry?.catalog?.discovery === 'unsupported' ? (
              <span key={p.id}>{p.label} · No catalog</span>
            ) : null
          })}
          {value && !busy && !selected && <span>Selected model unavailable · {value.modelId}</span>}
          <div className="ac-ModelList">
            {[...sections].map(([title, items]) => (
              <div role="group" aria-label={title} key={title}>
                <strong className="ac-ModelSection">{title}</strong>
                {items.map((m) => {
                  const key = pair(m),
                    isSelected = value && pair(value) === key,
                    pinned = favorites.some((v) => pair(v) === key)
                  return (
                    <div
                      className="ac-ModelRow"
                      key={key}
                      data-selected={!!isSelected}
                      data-active={focused === m}
                    >
                      <Button
                        id={id + '-' + positions.get(m)}
                        variant="ghost"
                        aria-pressed={!!isSelected}
                        aria-disabled={!!reason(m)}
                        onClick={() => choose(m)}
                      >
                        <Inline as="span" wrap={false} className="ac-ModelText">
                          <span className="ac-ModelAvatar" aria-hidden>
                            {(name(m.providerId)[0] ?? '?').toUpperCase()}
                          </span>
                          <strong className="ac-ModelName">{m.label}</strong>
                          {m.id !== m.label && <code className="ac-ModelId">{m.id}</code>}
                          <Inline as="span" wrap={false} className="ac-ModelTags">
                            {reason(m) ? (
                              <span className="ac-ModelMeta">{reason(m)}</span>
                            ) : (
                              <>
                                {capabilities
                                  .filter((k) => m.capabilities[k] && k !== 'embedding')
                                  .map((k) => (
                                    <span className="ac-ModelCap" key={k} title={labels[k]}>
                                      <CapabilityIcon kind={k} />
                                      <span className="ac-ModelSr">{labels[k]}</span>
                                    </span>
                                  ))}
                                {m.capabilities.embedding && <span className="ac-ModelPill">Embedding</span>}
                                {m.source === 'custom' && <span className="ac-ModelPill">Custom</span>}
                              </>
                            )}
                            {contextLabel(m.contextWindow) && (
                              <span className="ac-ModelContext" title="Context window">
                                {contextLabel(m.contextWindow)}
                              </span>
                            )}
                          </Inline>
                        </Inline>
                      </Button>
                      <IconButton
                        aria-label={(pinned ? 'Unpin ' : 'Pin ') + m.label}
                        size="sm"
                        variant="ghost"
                        pressed={pinned}
                        icon={<Star filled={pinned} />}
                        onClick={() => {
                          const next = pinned
                            ? favorites.filter((v) => pair(v) !== key)
                            : [...favorites, { providerId: m.providerId, modelId: m.id }]
                          star(next)
                          onPinnedChange?.(next)
                        }}
                      />
                      <span className="ac-ModelCheck" aria-hidden>
                        {isSelected && <Check />}
                      </span>
                    </div>
                  )
                })}
              </div>
            ))}
            {!!providerId &&
              (!rows.length || [...entries.values()].some((e) => e.catalog?.discovery === 'unsupported')) &&
              !busy && (
                <Stack gap="gap">
                  <Select
                    aria-label="Custom model provider"
                    options={providers.map((p) => ({ label: p.label, value: p.id }))}
                    value={providerId}
                    onChange={(e) => target(e.target.value)}
                  />
                  <Button disabled={!!manualReason} onClick={() => choose(candidate)}>
                    Add custom model ID
                  </Button>
                  <span className="ac-ModelMeta">{manualReason ?? 'Capabilities unknown'}</span>
                </Stack>
              )}
          </div>
          <div role="status" className="ac-ModelFooter-hint">
            <span className="ac-ModelKeys" aria-hidden>
              ↑ ↓ navigate · ↵ select
            </span>
            <span>
              {busy ? <LoadingState inline label="Refreshing models" /> : rows.length + (rows.length === 1 ? ' model' : ' models')}
            </span>
            <span className="ac-ModelSr">{active && focused ? focused.label + ' ' + (reason(focused) ?? '') : ''}</span>
          </div>
        </Stack>
      </ModelOverlay>
    </span>
  )
}
