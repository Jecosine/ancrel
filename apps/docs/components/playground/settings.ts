import { DEFAULT_CONTEXT, DENSITIES, THEMES } from '@ancrel/tokens'

export type Control = { name: string; initial: string; options?: readonly string[]; toggle?: boolean }
export type Settings = Record<string, string>
const choice = (name: string, initial: string, options: readonly string[]): Control => ({ name, initial, options })
const toggle = (name: string, on = false): Control => ({ name, initial: String(on), toggle: true, options: ['false', 'true'] })
const size = choice('size', 'md', ['sm', 'md'])
const disabled = toggle('disabled')

export const contexts = [
  choice('theme', DEFAULT_CONTEXT.theme, THEMES),
  choice('density', DEFAULT_CONTEXT.density, DENSITIES),
]
export const matrixView = choice('matrix', 'selected', ['selected', 'all'])

const controls: Record<string, Control[]> = {
  'fe.button': [choice('variant', 'secondary', ['primary', 'secondary', 'ghost', 'danger']), size,
    toggle('loading'), { name: 'loadingLabel', initial: 'Saving' }, disabled],
  'fe.icon-button': [choice('variant', 'ghost', ['ghost', 'secondary']), size, toggle('pressed'), disabled,
    { name: 'aria-label', initial: 'Pin item' }],
  'fe.badge': [choice('tone', 'neutral', ['neutral', 'accent', 'success', 'warning', 'danger', 'info']),
    choice('variant', 'soft', ['soft', 'outline'])],
  'fe.status-badge': [choice('status', 'success', ['success', 'warning', 'danger', 'info', 'neutral']),
    { name: 'label', initial: 'Build status' }],
  'fe.checkbox': [choice('checked', 'false', ['false', 'true', 'mixed']), disabled],
  'fe.field': [toggle('required')],
  'fe.select': [size, toggle('invalid'), disabled],
  'fe.table': [toggle('stickyHeader')],
  'fe.safe-image': [{ name: 'alt', initial: 'Mountain silhouette' }, choice('loading', 'lazy', ['lazy', 'eager'])],
}

// These fixtures exercise library calls and workspace slots whose descriptors have no editableProps.
const fixtures: Record<string, Control[]> = {
  'fe.activity-rail': [toggle('showLabels', true)],
  'fe.workspace-shell': [toggle('inspector', true)],
  'fe.resizable-split': [toggle('rightPane', true)],
  'fe.tokens': [choice('token', 'sys.action.accent', ['sys.action.accent', 'sys.surface.chrome', 'sys.status.success.fg'])],
  'fe.ime': [choice('shortcut', 'enter', ['enter', 'mod-enter'])],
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
  return Object.fromEntries(fields.map(({ name, initial, toggle }) => {
    const value = settings[name]
    if (toggle || (name === 'checked' && value !== 'mixed')) return [name, value === 'true']
    // Keep names for assistive technology when a text editor has been cleared.
    return [name, ['label', 'aria-label', 'loadingLabel'].includes(name) && !value.trim() ? initial : value]
  }))
}
