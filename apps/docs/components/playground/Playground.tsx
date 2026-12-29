'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { DENSITIES, THEMES } from '@ancrel/tokens'
import dynamic from 'next/dynamic'
import { Field, Inline, Surface, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, CodeBlock, Checkbox, Select, TextInput } from '@ancrel/ui'
import { releaseHref } from '@/lib/paths'
import { contexts, matrixView, readSettings, sampleControls, sampleProps, type Control, type Settings } from './settings'
import { Sample as ActivityRailSample } from './samples/activity-rail'
import { Sample as BadgeSample } from './samples/badge'
import { Sample as ButtonSample } from './samples/button'
import { Sample as ChatComposerSample } from './samples/chat-composer'
import { Sample as CheckboxSample } from './samples/checkbox'
import { Sample as ClientCoreSample } from './samples/client-core'
import { Sample as DataTableSample } from './samples/data-table'
import { Sample as DialogSample } from './samples/dialog'
import { Sample as DisclosureSample } from './samples/disclosure'
import { Sample as BottomSheetSample } from './samples/bottom-sheet'
import { Sample as ChipBarSample } from './samples/chip-bar'
import { Sample as DrawerSample } from './samples/drawer'
import { Sample as ErrorCardSample } from './samples/error-card'
import { Sample as EventListSample } from './samples/event-list'
import { Sample as FieldSample } from './samples/field'
import { Sample as FilterBarSample } from './samples/filter-bar'
import { Sample as IconButtonSample } from './samples/icon-button'
import { Sample as ImeSample } from './samples/ime'
import { Sample as NavTreeSample } from './samples/nav-tree'
import { Sample as OverlaySample } from './samples/overlay'
import { Sample as PopoverSample } from './samples/popover'
import { Sample as ProgressSample } from './samples/progress'
import { Sample as ResizableSplitSample } from './samples/resizable-split'
import { Sample as RegionOverlaySample } from './samples/region-overlay'
import { Sample as SafeImageSample } from './samples/safe-image'
import { Sample as SegmentedControlSample } from './samples/segmented-control'
import { Sample as ChoiceGroupSample } from './samples/choice-group'
import { Sample as SliderSample } from './samples/slider'
import { Sample as SelectSample } from './samples/select'
import { Sample as SimpleMarkdownSample } from './samples/simple-markdown'
import { Sample as StatusBadgeSample } from './samples/status-badge'
import { Sample as TableSample } from './samples/table'
import { Sample as TabsSample } from './samples/tabs'
import { Sample as ToastSample } from './samples/toast'
import { Sample as TokensSample } from './samples/tokens'
import { Sample as TooltipSample } from './samples/tooltip'
import { Sample as TranscriptSample } from './samples/transcript'
import { Sample as UnifiedDiffBlockSample } from './samples/unified-diff-block'
import { Sample as WorkspaceShellSample } from './samples/workspace-shell'
import { Sample as WorkDispatchTreeSample } from './samples/work-dispatch-tree'
import { Sample as CollapsibleSplitSample } from './samples/collapsible-split'
import { Sample as ScopePolicyMatrixSample } from './samples/scope-policy-matrix'
import { Sample as CodeBlockSample } from './samples/code-block'
import { Sample as SplitButtonSample } from './samples/split-button'
import { Sample as StepsSample } from './samples/steps'
import { Sample as DomainBarSample } from './samples/domain-bar'
import { Sample as PageOutlineSample } from './samples/page-outline'
import { Sample as MetadataStripSample } from './samples/metadata-strip'
import { Sample as ShowcaseStageSample } from './samples/showcase-stage'
import { Sample as LayoutSample } from './samples/layout'

const samples = {
  'fe.model-role-matrix': dynamic(() => import('../../../../examples/fe.model-role-matrix/App')),
  'fe.provider-manager': dynamic(() => import('../../../../examples/fe.provider-manager/App')),
  'fe.provider-config-form': dynamic(() => import('../../../../examples/fe.provider-config-form/App')),
  'fe.provider-connection-tester': dynamic(() => import('../../../../examples/fe.provider-connection-tester/App')),
  'fe.model-picker': dynamic(() => import('../../../../examples/fe.model-picker/App')),
  'fe.showcase-stage': ShowcaseStageSample,
  'fe.metadata-strip': MetadataStripSample,
  'fe.page-outline': PageOutlineSample,
  'fe.domain-bar': DomainBarSample,
  'fe.steps': StepsSample,
  'fe.layout': LayoutSample,
  'fe.split-button': SplitButtonSample,
  'fe.code-block': CodeBlockSample,
  'fe.activity-rail': ActivityRailSample,
  'fe.badge': BadgeSample,
  'fe.button': ButtonSample,
  'fe.chat-composer': ChatComposerSample,
  'fe.checkbox': CheckboxSample,
  'fe.client-core': ClientCoreSample,
  'fe.data-table': DataTableSample,
  'fe.dialog': DialogSample,
  'fe.disclosure': DisclosureSample,
  'fe.bottom-sheet': BottomSheetSample,
  'fe.chip-bar': ChipBarSample,
  'fe.drawer': DrawerSample,
  'fe.error-card': ErrorCardSample,
  'fe.event-list': EventListSample,
  'fe.field': FieldSample,
  'fe.filter-bar': FilterBarSample,
  'fe.icon-button': IconButtonSample,
  'fe.ime': ImeSample,
  'fe.flow': dynamic(() => import('./samples/flow').then(module => module.Sample)),
  'fe.math': dynamic(() => import('./samples/math').then(module => module.Sample)),
  'fe.nav-tree': NavTreeSample,
  'fe.overlay': OverlaySample,
  'fe.popover': PopoverSample,
  'fe.progress': ProgressSample,
  'fe.resizable-split': ResizableSplitSample,
  'fe.region-overlay': RegionOverlaySample,
  'fe.safe-image': SafeImageSample,
  'fe.segmented-control': SegmentedControlSample,
  'fe.choice-group': ChoiceGroupSample,
  'fe.slider': SliderSample,
  'fe.select': SelectSample,
  'fe.simple-markdown': SimpleMarkdownSample,
  'fe.status-badge': StatusBadgeSample,
  'fe.table': TableSample,
  'fe.tabs': TabsSample,
  'fe.toast': ToastSample,
  'fe.tokens': TokensSample,
  'fe.tooltip': TooltipSample,
  'fe.transcript': TranscriptSample,
  'fe.unified-diff-block': UnifiedDiffBlockSample,
  'fe.workspace-shell': WorkspaceShellSample,
  'fe.work-dispatch-tree': WorkDispatchTreeSample,
  'fe.collapsible-split': CollapsibleSplitSample,
  'fe.scope-policy-matrix': ScopePolicyMatrixSample,
}
const tokens = ['@ancrel/tokens/css']
const ui = [...tokens, '@ancrel/ui/styles.css']
const workspace = [...ui, '@ancrel/workspace/styles.css']
const sampleStyles: Record<keyof typeof samples, string[]> = {
  'fe.model-role-matrix': [...workspace, '@ancrel/workspace/model/styles.css'],
  'fe.provider-manager': [...workspace, '@ancrel/workspace/model/styles.css'],
  'fe.provider-config-form': [...workspace, '@ancrel/workspace/model/styles.css'],
  'fe.provider-connection-tester': [...workspace, '@ancrel/workspace/model/styles.css'],
  'fe.model-picker': [...workspace, '@ancrel/workspace/model/styles.css'],
  'fe.activity-rail': workspace,
  'fe.badge': ui,
  'fe.bottom-sheet': ui,
  'fe.button': ui,
  'fe.chat-composer': workspace,
  'fe.checkbox': ui,
  'fe.chip-bar': ui,
  'fe.client-core': [],
  'fe.code-block': ui,
  'fe.data-table': workspace,
  'fe.dialog': ui,
  'fe.disclosure': ui,
  'fe.domain-bar': workspace,
  'fe.drawer': ui,
  'fe.error-card': ui,
  'fe.event-list': workspace,
  'fe.field': ui,
  'fe.filter-bar': workspace,
  'fe.icon-button': ui,
  'fe.ime': workspace,
  'fe.flow': [...tokens, '@ancrel/flow/styles.css'],
  'fe.math': workspace,
  'fe.metadata-strip': workspace,
  'fe.nav-tree': workspace,
  'fe.overlay': ui,
  'fe.page-outline': workspace,
  'fe.popover': ui,
  'fe.progress': ui,
  'fe.resizable-split': workspace,
  'fe.region-overlay': ui,
  'fe.safe-image': ui,
  'fe.segmented-control': ui,
  'fe.choice-group': ui,
  'fe.slider': ui,
  'fe.select': ui,
  'fe.showcase-stage': workspace,
  'fe.simple-markdown': workspace,
  'fe.split-button': ui,
  'fe.status-badge': ui,
  'fe.steps': ui,
  'fe.layout': ui,
  'fe.table': ui,
  'fe.tabs': ui,
  'fe.toast': ui,
  'fe.tokens': tokens,
  'fe.tooltip': ui,
  'fe.transcript': workspace,
  'fe.unified-diff-block': workspace,
  'fe.workspace-shell': workspace,
  'fe.work-dispatch-tree': workspace,
  'fe.collapsible-split': ui,
  'fe.scope-policy-matrix': workspace,
}

const Playground = createContext<{
  id: keyof typeof samples; fields: Control[]; settings: Settings; update: (name: string, value: string) => void
} | null>(null)

export function PlaygroundProvider({ id, editable, children }: { id: string; editable: string[]; children: ReactNode }) {
  const fields = useMemo(() => sampleControls(id, editable), [id, editable])
  const all = useMemo(() => [...contexts, ...fields, matrixView], [fields])
  const [settings, setSettings] = useState(() => readSettings(all, new URLSearchParams()))
  useEffect(() => {
    const sync = () => setSettings(readSettings(all, new URLSearchParams(location.search)))
    sync()
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [all])
  function update(name: string, value: string) {
    const url = new URL(location.href)
    url.searchParams.set(name, value)
    history.replaceState(history.state, '', url)
    setSettings(readSettings(all, url.searchParams))
  }
  return <Playground.Provider value={{ id: id as keyof typeof samples, fields, settings, update }}>{children}</Playground.Provider>
}

function Editor({ fields }: { fields: Control[] }) {
  const { settings, update } = useContext(Playground)!
  return <Inline gap="inset" className="ac-play-fields">{fields.map(({ name, options, toggle }) => toggle
    ? <Checkbox key={name} label={name} checked={settings[name] === 'true'} onCheckedChange={next => update(name, String(next))} />
    : <Field key={name} label={name}>{options
      ? <Select value={settings[name]} onChange={e => update(name, e.target.value)}
        options={options.map(value => ({ value, label: value }))} />
      : <TextInput value={settings[name]} onChange={e => update(name, e.target.value)} />}</Field>)}</Inline>
}

function Specimen({ settings }: { settings: Settings }) {
  const { id, fields } = useContext(Playground)!
  const Sample = samples[id] as ComponentType<Record<string, unknown>>
  const props = sampleProps(fields, settings)
  return <Surface radius="md" className="ac-play-specimen" data-example={id} data-theme={settings.theme} data-density={settings.density}>
    <Sample key={JSON.stringify(props)} {...props} />
  </Surface>
}

function StateMatrix() {
  const { id, fields, settings, update } = useContext(Playground)!
  const axes = ['variant', 'tone', 'status', 'size', 'checked'].filter(key => fields.some(f => f.name === key))
  const variants = axes.reduce<Settings[]>((rows, name) =>
    rows.flatMap(row => fields.find(field => field.name === name)!.options!.map(value => ({ ...row, [name]: value }))), [{}])
  // A second copy of an entire workspace would duplicate named landmarks.
  // Only tabulate actual variants and stateful control props.
  if (id === 'fe.scope-policy-matrix') return null
  if (!axes.length && !fields.some(field => field.name === 'disabled')) return null
  const interactive = ['fe.button', 'fe.icon-button', 'fe.select', 'fe.segmented-control', 'fe.slider', 'fe.checkbox', 'fe.field', 'fe.activity-rail',
    'fe.ime', 'fe.resizable-split', 'fe.workspace-shell'].includes(id)
  const states = ['Default', ...(interactive ? ['Hover', 'Focus-visible', 'Active'] : []),
    ...(fields.some(field => field.name === 'disabled') ? ['Disabled'] : []), ...(id === 'fe.button' ? ['Loading'] : [])]
  const scopes = settings.matrix === 'all' ? THEMES.flatMap(theme => DENSITIES.map(density => ({ theme, density })))
    : [{ theme: settings.theme, density: settings.density }]
  return <section><h2>State matrix</h2>
    <Field label="Matrix contexts"><Select value={settings.matrix} onChange={e => update('matrix', e.target.value)} options={[
      { value: 'selected', label: 'Selected context' }, { value: 'all', label: 'All contexts' },
    ]} /></Field>
    {interactive && <p>Hover a specimen, Tab to focus, or hold the pointer down to inspect its native state.</p>}
    <div className="ac-play-scroll" tabIndex={0} role="region" aria-label="State matrix specimens">
      {scopes.map(scope => <Table key={scope.theme + scope.density} caption={scope.theme + ' / ' + scope.density}>
        <TableHeader><TableRow><TableHead scope="col">Variant</TableHead>{states.map(state => <TableHead scope="col" key={state}>{state}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{variants.map(variant => <TableRow key={JSON.stringify(variant)}><TableHead scope="row">{Object.values(variant).join(' / ') || 'Sample'}</TableHead>
          {states.map(state => <TableCell key={state}><Specimen settings={{ ...settings, ...scope, ...variant, open: 'false', defaultOpen: 'false', disabled: String(state === 'Disabled'),
            ...(id === 'fe.button' ? { loading: String(state === 'Loading') } : {}) }} /></TableCell>)}</TableRow>)}</TableBody></Table>)}
    </div></section>
}

export function Preview({ hasEditable }: { hasEditable: boolean }) {
  const { settings, fields, id } = useContext(Playground)!
  const composer = id === 'fe.chat-composer'
  return <><h2>Preview</h2>{!composer && <Editor fields={contexts} />}<Specimen settings={settings} />
    {composer && <Editor fields={contexts} />}
    <h2>{hasEditable ? 'Props editor' : 'Example controls'}</h2><Editor fields={fields} /><StateMatrix /></>
}

export function LiveSource({ source }: { source: string }) {
  const { fields, settings, id } = useContext(Playground)!
  const attributes = Object.entries(sampleProps(fields, settings)).map(([name, value]) =>
    name + '={' + JSON.stringify(value) + '}').join('\n        ')
  const styles = sampleStyles[id].map(path => "import '" + path + "'")
  const call = 'export default function Preview() {\n  return (\n    <div data-theme="' +
    settings.theme + '" data-density="' + settings.density + '">\n      <Sample\n        ' + attributes + '\n      />\n    </div>\n  )\n}'
  const code = ["'use client'", styles.join('\n'), source.trimEnd(), call].join('\n\n')
  return <><h2>Live source</h2><div aria-label="Live source" role="region"><CodeBlock code={code} language="tsx" /></div>
    <a href={releaseHref('playground/')}>All playgrounds</a></>
}
