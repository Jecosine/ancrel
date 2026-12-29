import { DEFAULT_CONTEXT, DENSITIES, THEMES } from '@ancrel/tokens'

export type Control = { name: string; initial: string; options?: readonly string[]; toggle?: boolean; numeric?: boolean }
export type Settings = Record<string, string>
const choice = (name: string, initial: string, options: readonly string[]): Control => ({ name, initial, options })
const toggle = (name: string, on = false): Control => ({ name, initial: String(on), toggle: true, options: ['false', 'true'] })
const size = choice('size', 'md', ['sm', 'md'])
const text = (name: string, initial: string): Control => ({ name, initial })
const numeric = (name: string, initial: string, options: string[]): Control => ({ ...choice(name, initial, options), numeric: true })
const placement = choice('placement', 'bottom', ['top', 'bottom', 'left', 'right'])
const disabled = toggle('disabled')

export const contexts = [
  choice('theme', DEFAULT_CONTEXT.theme, THEMES),
  choice('density', DEFAULT_CONTEXT.density, DENSITIES),
]
export const matrixView = choice('matrix', 'selected', ['selected', 'all'])

const controls: Record<string, Control[]> = {
  'fe.dialog': [toggle('open'), toggle('busy'), text('title', 'Review build'), text('description', 'Inspect the build summary.')],
  'fe.bottom-sheet': [toggle('open'), toggle('modal', true), choice('defaultDetent', 'half', ['peek', 'half', 'full']), text('title', 'Build checks')],
  'fe.chip-bar': [text('aria-label', 'Run status')],
  'fe.drawer': [toggle('open'), choice('side', 'right', ['left', 'right', 'bottom']), toggle('busy'), text('title', 'Build details')],
  'fe.popover': [toggle('open'), toggle('defaultOpen'), placement, text('aria-label', 'Display options')],
  'fe.tooltip': [text('content', 'Keyboard shortcut: Ctrl + P'), numeric('delayMs', '300', ['0', '300', '600']), placement],
  'fe.tabs': [choice('orientation', 'horizontal', ['horizontal', 'vertical'])],
  'fe.progress': [numeric('value', '2', ['0', '1', '2', '4']), numeric('max', '4', ['4', '8']), toggle('indeterminate')],
  'fe.error-card': [choice('tone', 'danger', ['danger', 'warning', 'info']), text('code', 'E_UPLOAD')],
  'fe.disclosure': [toggle('defaultOpen')],
  'fe.button': [choice('variant', 'secondary', ['primary', 'secondary', 'ghost', 'danger', 'soft']), size,
    choice('tone', 'neutral', ['neutral', 'accent', 'warning']), toggle('fullWidth'),
    toggle('loading'), { name: 'loadingLabel', initial: 'Saving' }, disabled],
  'fe.icon-button': [choice('variant', 'ghost', ['ghost', 'secondary', 'soft', 'primary']),
    choice('tone', 'neutral', ['neutral', 'accent']), choice('shape', 'rounded', ['rounded', 'circle']), size, toggle('pressed'), disabled,
    { name: 'aria-label', initial: 'Pin item' }],
  'fe.badge': [choice('tone', 'neutral', ['neutral', 'accent', 'success', 'warning', 'danger', 'info']),
    choice('variant', 'soft', ['soft', 'outline'])],
  'fe.status-badge': [choice('status', 'success', ['success', 'warning', 'danger', 'info', 'neutral']),
    { name: 'label', initial: 'Build status' }],
  'fe.checkbox': [choice('checked', 'false', ['false', 'true', 'mixed']), choice('shape', 'square', ['square', 'circle']), disabled],
  'fe.field': [toggle('required')],
  'fe.segmented-control': [size, toggle('fullWidth')],
  'fe.choice-group': [choice('columns', 'auto', ['auto', '2', '3', '4'])],
  'fe.slider': [toggle('showValue', true), choice('layout', 'stacked', ['stacked', 'inline']), disabled, numeric('step', '1', ['1', '5', '10'])],
  'fe.select': [size, toggle('invalid'), disabled],
  'fe.table': [toggle('stickyHeader')],
  'fe.safe-image': [{ name: 'alt', initial: 'Mountain silhouette' }, choice('loading', 'lazy', ['lazy', 'eager'])],
  'fe.nav-tree': [choice('countVisibility', 'collapsed', ['collapsed', 'always', 'never']), text('heading', 'Documentation')],
}

// These fixtures exercise library calls and workspace slots whose descriptors have no editableProps.
const fixtures: Record<string, Control[]> = {
  'fe.region-overlay': [choice('label', '1', ['1', '2']), toggle('draft'), toggle('showWindow', true)],
  'fe.model-role-matrix': [choice('scenario','Cloud',['Cloud', 'ACP', 'Custom ID'])],
  'fe.provider-manager': [choice('scenario','Connected',['Connected', '401', 'CORS', 'HTML 200', 'Unverified', 'ACP'])],
  'fe.provider-config-form': [choice('scenario','Connected',['Connected', '401', 'CORS', 'HTML 200', 'Unverified', 'ACP'])],
  'fe.provider-connection-tester': [choice('scenario','Connected',['Connected', '401', 'CORS', 'HTML 200', 'Unverified', 'ACP'])],
  'fe.model-picker': [choice('scenario','Cloud',['Cloud', 'ACP', 'Custom ID'])],
  'fe.code-block': [choice('tone', 'contrast', ['contrast', 'surface']), text('code', 'pnpm install')],
  'fe.split-button': [toggle('busy'), disabled, size],
  'fe.steps': [choice('layout', 'split', ['split', 'stack'])],
  'fe.layout': [choice('gap', 'gap', ['tight', 'snug', 'gap', 'section'])],
  'fe.domain-bar': [choice('activeId', 'Guide', ['Guide', 'API']), text('brand', 'Atlas')],
  'fe.page-outline': [text('title', 'Guide outline')],
  'fe.metadata-strip': [choice('variant', 'inline', ['inline', 'inspector'])],
  'fe.showcase-stage': [choice('defaultView', 'preview', ['preview', 'code']), toggle('showThemeControl', true), toggle('showDensityControl', true)],
  'fe.flow': [choice('wireStyle', 'orthogonal', ['orthogonal', 'bezier']), choice('viewMode', 'narrowed', ['narrowed', 'full']), toggle('expandSubDag'), toggle('expandRollout'), toggle('showInspector', true)],
  'fe.math': [text('source', String.raw`\frac{1}{3}`), toggle('display', true), toggle('markdown')],
  'fe.overlay': [text('message', 'Preview inherits the selected theme and density.')],
  'fe.toast': [text('message', 'Draft saved')],
  'fe.chat-composer': [toggle('compact')],
  'fe.simple-markdown': [text('source', '**Build** completed in 38 seconds.')],
  'fe.unified-diff-block': [toggle('localPreview'), choice('narrowMode', 'files', ['plain', 'files'])],
  'fe.filter-bar': [text('placeholder', 'File name'), choice('narrowMode', 'sheet', ['wrap', 'sheet'])],
  'fe.data-table': [numeric('pageSize', '2', ['1', '2', '3'])],
  'fe.event-list': [toggle('expanded', true)],
  'fe.transcript': [text('reply', 'Added a package index.')],
  'fe.client-core': [text('message', 'Build complete')],
  'fe.activity-rail': [toggle('showLabels', true)],
  'fe.workspace-shell': [toggle('inspector', true), choice('preset', 'workbench', [ 'workbench', 'studio', 'editorial'])],
  'fe.resizable-split': [toggle('rightPane', true)],
  'fe.tokens': [choice('token', 'sys.action.accent', ['sys.action.accent', 'sys.surface.chrome', 'sys.status.success.fg'])],
  'fe.ime': [choice('shortcut', 'enter', ['enter', 'mod-enter'])],
  'fe.work-dispatch-tree': [choice('variant', 'compact', ['compact', 'detailed'])],
  'fe.collapsible-split': [choice('orientation', 'horizontal', ['horizontal', 'vertical'])],
  'fe.scope-policy-matrix': [choice('variant', 'detailed', ['compact', 'detailed'])],
}

export function sampleControls(id: string, editable: string[]) {
  return controls[id]?.filter(control => editable.includes(control.name)) ?? fixtures[id]
}

export function readSettings(fields: Control[], query: URLSearchParams) {
  return Object.fromEntries(fields.map(({ name, initial, options }) => {
    const value = query.get(name)
    return [name, value !== null && (!options || options.includes(value)) ? value : initial]
  }))
}

export function sampleProps(fields: Control[], settings: Settings) {
  return Object.fromEntries(fields.map(({ name, initial, toggle, numeric }) => {
    const value = settings[name]
    if (numeric || (name === 'columns' && value !== 'auto')) return [name, Number(value)]
    if (toggle || (name === 'checked' && value !== 'mixed')) return [name, value === 'true']
    // Keep names for assistive technology when a text editor has been cleared.
    return [name, ['label', 'aria-label', 'loadingLabel', 'title', 'content'].includes(name) && !value.trim() ? initial : value]
  }))
}
