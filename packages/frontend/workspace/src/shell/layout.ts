import type { ShellPane, ShellLayout } from './types.js'

interface Slots {
  sidebar: boolean
  inspector: boolean
  rail: boolean
  outline: boolean
  inlineProperties: boolean
  wide: boolean
  collapsed: boolean
  requested: ShellPane
  persistKey?: string
}

export function resolveLayout(mode: ShellLayout, narrow: boolean, slots: Slots) {
  const editorial = mode === 'editorial'
  const studio = mode === 'studio'
  const navigation = slots.sidebar || (studio && narrow && slots.rail)
  const drawer = navigation && narrow
  const details = editorial ? slots.outline || slots.inspector : slots.inspector
  const sheet = narrow && (details || (editorial && slots.inlineProperties))
  const pane: ShellPane = slots.requested === 'sidebar' && drawer ? 'sidebar'
    : slots.requested === 'inspector' && sheet ? 'inspector' : 'main'
  return {
    pane, drawer, sheet, modal: studio, fixed: editorial,
    left: !narrow && !studio && slots.sidebar,
    rememberLeft: narrow && mode === 'workbench' && slots.sidebar,
    right: !narrow && details && (editorial ? slots.wide : !studio || !slots.collapsed),
    toggleInspector: !narrow && studio && details,
    rail: !slots.rail || editorial ? undefined : !narrow ? 'side' : studio ? 'drawer' : 'bottom',
    properties: slots.inlineProperties && (editorial ? !narrow : studio || narrow),
    companion: narrow && editorial,
    persistKey: !editorial && slots.persistKey ? slots.persistKey + ':' + mode : undefined,
  }
}
