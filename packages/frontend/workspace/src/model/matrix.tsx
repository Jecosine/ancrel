import * as React from 'react'
import { ActionBar, Button, Divider, Field, FieldGroup, Select, Stack, TextInput } from '@ancrel/ui'
import { DataTable } from '../data-table/index.js'
import { pair, useCatalog, type CatalogProps } from './catalog.js'
import { Picker } from './picker.js'
import { ModelOverlay, useMobile } from './overlay.js'
import type {
  InferenceParams,
  ModelCapabilities,
  ModelDescriptor,
  ModelSelection,
  RoleBindings,
} from './contract.js'

export interface ParameterSupport {
  temperature?: { min: number; max: number }
  maxOutputTokens?: number
  reasoningEffort?: readonly NonNullable<InferenceParams['reasoningEffort']>[]
}
export interface InferenceParamsPopoverProps {
  value?: InferenceParams
  support: ParameterSupport
  onChange(params: InferenceParams): void
  label?: string
  disabled?: boolean
}
function summary(p: InferenceParams = {}) {
  return (
    [
      p.reasoningEffort,
      p.temperature !== undefined ? 'Temp ' + p.temperature : null,
      p.maxOutputTokens ? p.maxOutputTokens + ' tokens' : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'Model default'
  )
}
export function InferenceParamsPopover({
  value = {},
  support,
  onChange,
  label = 'Parameters',
  disabled,
}: InferenceParamsPopoverProps) {
  const mobile = useMobile()
  const [open, set] = React.useState(false)
  const [detent, setDetent] = React.useState<'half' | 'full'>('half')
  const [temp, temperature] = React.useState('')
  const [limit, tokens] = React.useState('')
  const [effort, reason] = React.useState<InferenceParams['reasoningEffort']>()
  const range = support.temperature
  const badTemp =
    temp !== '' &&
    (!range ||
      !/^\d*\.?\d+$/.test(temp) ||
      !Number.isFinite(+temp) ||
      +temp < Math.max(0, range.min) ||
      +temp > Math.min(2, range.max))
  const badLimit =
    limit !== '' &&
    (!support.maxOutputTokens ||
      !/^\d+$/.test(limit) ||
      !Number.isSafeInteger(+limit) ||
      +limit < 1 ||
      +limit > support.maxOutputTokens)
  function change(v: boolean) {
    set(v)
    if (v) {
      setDetent('half')
      temperature(value.temperature?.toString() ?? '')
      tokens(value.maxOutputTokens?.toString() ?? '')
      reason(value.reasoningEffort)
    }
  }
  return (
    <ModelOverlay
      title={label}
      mobile={mobile}
      detent={detent}
      setDetent={setDetent}
      open={open}
      change={change}
      variant="panel"
      trigger={
        <Button
          variant="secondary"
          size="sm"
          className="ac-ModelOverride"
          aria-label={label + ' · ' + summary(value)}
          disabled={disabled || !(range || support.maxOutputTokens || support.reasoningEffort?.length)}
        >
          <span className="ac-ModelName">{summary(value)}</span>
        </Button>
      }
    >
      <Stack className="ac-ModelParams" gap={mobile ? 'snug' : 'none'}>
        <Stack padding={mobile ? 'none' : 'inset'} gap="gap">
          <FieldGroup gap={mobile ? 'snug' : 'gap'}>
            {!!support.reasoningEffort?.length && (
              <Field
                label="Reasoning effort"
                action={
                  effort && (
                    <Button size="sm" variant="ghost" aria-label="Reset reasoning effort" onClick={() => reason(undefined)}>
                      Reset
                    </Button>
                  )
                }
              >
                <Select
                  value={effort ?? ''}
                  onChange={(e) => reason(e.target.value as InferenceParams['reasoningEffort'])}
                  options={[
                    { value: '', label: 'Model default' },
                    ...support.reasoningEffort.map((value) => ({ value, label: value })),
                  ]}
                />
              </Field>
            )}
            {range && (
              <Field
                label="Temperature"
                error={badTemp ? 'Enter ' + range.min + ' to ' + range.max : undefined}
                action={
                  temp !== '' && (
                    <Button size="sm" variant="ghost" aria-label="Reset temperature" onClick={() => temperature('')}>
                      Reset
                    </Button>
                  )
                }
              >
                <TextInput
                  inputMode="decimal"
                  value={temp}
                  placeholder="Model default"
                  onChange={(e) => temperature(e.target.value)}
                />
              </Field>
            )}
            {!!support.maxOutputTokens && (
              <Field
                label="Max output tokens"
                error={badLimit ? 'Enter 1 to ' + support.maxOutputTokens : undefined}
                action={
                  limit !== '' && (
                    <Button size="sm" variant="ghost" aria-label="Reset max output tokens" onClick={() => tokens('')}>
                      Reset
                    </Button>
                  )
                }
              >
                <TextInput
                  inputMode="numeric"
                  value={limit}
                  placeholder="Model default"
                  onChange={(e) => tokens(e.target.value)}
                />
              </Field>
            )}
          </FieldGroup>
        </Stack>
        <Divider />
        <ActionBar justify="end" gap="snug" padding={mobile ? 'none' : 'inset'}>
          <Button onClick={() => set(false)}>Cancel</Button>
          <Button
            variant="primary"
            disabled={badTemp || badLimit}
            onClick={() => {
              onChange({
                ...(effort ? { reasoningEffort: effort } : {}),
                ...(temp !== '' ? { temperature: +temp } : {}),
                ...(limit !== '' ? { maxOutputTokens: +limit } : {}),
              })
              set(false)
            }}
          >
            Apply
          </Button>
        </ActionBar>
      </Stack>
    </ModelOverlay>
  )
}
function hints(role: RoleSpec) {
  return [
    role.requiredCapabilities?.length
      ? 'Requires ' + role.requiredCapabilities.map((k) => capabilityLabels[k]).join(', ')
      : null,
    role.distinctFrom ? 'Independent provider' : null,
    role.locked ? 'Locked' : null,
  ].filter((v): v is string => !!v)
}
const capabilityLabels: Record<keyof ModelCapabilities, string> = {
  reasoning: 'Reasoning',
  tools: 'Tools',
  vision: 'Vision',
  streaming: 'Streaming',
  jsonOutput: 'JSON',
  embedding: 'Embedding',
}
export interface RoleSpec {
  id: string
  label: string
  locked?: boolean
  required?: boolean
  requiredCapabilities?: readonly (keyof ModelCapabilities)[]
  distinctFrom?: string
}
export interface ModelRoleMatrixProps extends CatalogProps {
  roles: readonly RoleSpec[]
  value: RoleBindings
  onChange(next: RoleBindings): void
  parameters?(model: ModelDescriptor): ParameterSupport
  validate?(role: RoleSpec, model: ModelDescriptor, bindings: RoleBindings): string | undefined
}
export function ModelRoleMatrix(props: ModelRoleMatrixProps) {
  const { roles, value, onChange, parameters, validate } = props
  const catalog = useCatalog(props, true)
  const rows = roles.map((role) => {
    const binding = value.roles[role.id]
    const selected = binding && catalog.models.find((m) => pair(m) === pair(binding))
    const other = role.distinctFrom && value.roles[role.distinctFrom]
    function unavailable(m: ModelDescriptor) {
      if (other && (m.providerId === other.providerId || m.id === other.modelId))
        return 'Choose an independent provider and model'
      return validate?.(role, m, value)
    }
    const issue = selected
      ? selected.deprecated || role.requiredCapabilities?.some((k) => !selected.capabilities[k])
        ? 'Model unavailable or missing capabilities'
        : unavailable(selected)
      : binding
      ? catalog.entries.get(binding.providerId)?.loading
        ? 'Checking model'
        : 'Unavailable · ' + binding.modelId
      : role.required
      ? 'Required'
      : undefined
    const support = selected
      ? parameters?.(selected) ?? {
          maxOutputTokens: selected.maxOutputTokens,
          reasoningEffort: selected.capabilities.reasoning ? (['low', 'medium', 'high'] as const) : undefined,
        }
      : {}
    function assign(next: ModelSelection) {
      if (!role.locked) onChange({ roles: { ...value.roles, [role.id]: next } })
    }
    return { role, issue, binding, support, assign, unavailable }
  })
  return (
    <div className="ac-ModelMatrix">
      <DataTable
        label="Model assignments"
        rows={rows}
        rowKey={(r) => r.role.id}
        columns={[
          {
            id: 'role',
            header: 'Role',
            cell: ({ role }) => (
              <Stack gap="none" className="ac-ModelText">
                <strong>{role.label}</strong>
                {hints(role).length > 0 && <span className="ac-ModelMeta">{hints(role).join(' · ')}</span>}
              </Stack>
            ),
          },
          {
            id: 'choice',
            header: 'Model',
            cell: ({ role, binding, assign, issue, unavailable }) => (
              <Stack gap="gap">
                <Picker
                  {...props}
                  catalog={catalog}
                  label={role.label + ' model'}
                  value={binding}
                  onChange={assign}
                  disabled={role.locked}
                  requiredCapabilities={role.requiredCapabilities}
                  unavailable={unavailable}
                />
                {issue && <span role="status">{issue}</span>}
              </Stack>
            ),
          },
          {
            id: 'params',
            header: 'Overrides',
            cell: ({ role, binding, assign, support, issue }) =>
              binding ? (
                <InferenceParamsPopover
                  key={pair(binding)}
                  label={role.label + ' parameters'}
                  support={support}
                  disabled={role.locked || !!issue}
                  value={binding.params}
                  onChange={(params) =>
                    assign({
                      modelId: binding.modelId,
                      providerId: binding.providerId,
                      ...(Object.keys(params).length ? { params } : {}),
                    })
                  }
                />
              ) : (
                '—'
              ),
          },
        ]}
      />
    </div>
  )
}
