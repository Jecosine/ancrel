import * as React from 'react'
import { BottomSheet, Button, Drawer, Inline } from '@ancrel/ui'
import { useControllableState } from '@ancrel/ui/internal'
import { NarrowShell, RailPlacement, useContainerSize } from '../narrow.js'
import { useSheetDock } from './dock.js'
import { useNavigationSwipe } from './swipe.js'
import { useReadingPosition } from './scroll.js'
import { resolveLayout } from './layout.js'
import { SplitLayout } from '../split/index.js'
import type { WorkspaceShellProps, ShellPane } from './types.js'

function present(slot: React.ReactNode) {
  return slot != null && typeof slot !== 'boolean' && slot !== '' && (!Array.isArray(slot) || slot.length > 0)
}

export const WorkspaceShell = React.forwardRef<HTMLDivElement, WorkspaceShellProps>(function WorkspaceShell(
  { titleBar, rail, sidebar, children, inspector, statusBar, split, theme, density, className,
    mainAs: Main = 'main', mainRef, narrowBreakpoint = 768, narrowPane, defaultNarrowPane = 'main',
    onNarrowPaneChange, labels, preset = 'workbench', inlineProperties, companionBar, outline,
    domainBar, outlineBreakpoint = 1160, inspectorCollapsed, defaultInspectorCollapsed = false,
    onInspectorCollapsedChange },
  ref,
) {
  const root = React.useRef<HTMLDivElement>(null)
  const active = React.useRef<HTMLElement>(null)
  const trackMain = React.useCallback((node: HTMLElement | null) => { active.current = node }, [])
  React.useImperativeHandle(ref, () => root.current!, [])
  React.useImperativeHandle(mainRef, () => active.current!, [Main])
  const preserve = useReadingPosition(root, active, narrowBreakpoint)
  const width = useContainerSize(root, true, preserve)
  const narrow = width !== undefined && width < narrowBreakpoint
  const editorial = preset === 'editorial'
  const [requested, show] = useControllableState('WorkspaceShell', narrowPane, defaultNarrowPane, onNarrowPaneChange)
  const [collapsed, collapse] = useControllableState(
    'WorkspaceShell inspector', inspectorCollapsed, defaultInspectorCollapsed, onInspectorCollapsedChange,
  )
  const layout = resolveLayout(preset, narrow, {
    sidebar: present(sidebar), rail: present(rail), inspector: present(inspector), outline: present(outline),
    inlineProperties: present(inlineProperties), wide: width !== undefined && width >= outlineBreakpoint,
    requested, collapsed, persistKey: split?.persistKey,
  })
  const { pane } = layout
  const previous = React.useRef<ShellPane>('main')
  React.useEffect(() => {
    // FocusScope normally returns focus to the opener. A resize or a removed
    // slot can remove that opener in the same commit as the overlay.
    const main = active.current!
    if (previous.current !== 'main' && pane === 'main' && main.ownerDocument.activeElement === main.ownerDocument.body) {
      main.focus({ preventScroll: true })
    }
    previous.current = pane
  }, [pane])
  const { dock, setSheet } = useSheetDock(root, narrow && !layout.modal && pane === 'inspector')
  const swipe = useNavigationSwipe(narrow && preset !== 'workbench' && layout.drawer, pane, show)
  const navigationLabel = labels?.showSidebar ?? (editorial ? 'Contents' : 'Show sidebar')
  const detailsLabel = labels?.showInspector ?? (editorial ? 'Details' : 'Show inspector')
  const details = editorial && present(outline) ? outline : inspector
  function trigger(name: 'sidebar' | 'inspector', label: string) {
    return <Button size="sm" className="ac-WorkspaceShell-trigger" aria-haspopup="dialog"
      aria-expanded={pane === name} onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        show(pane === name ? 'main' : name)
      }}>{label}</Button>
  }
  function side(name: 'sidebar' | 'inspector', content: React.ReactNode) {
    if (!present(content)) return
    return <div className="ac-WorkspaceShell-pane" data-pane={name} tabIndex={0}>{content}</div>
  }
  const dockNavigation = layout.companion && layout.drawer && present(domainBar)
  const title = present(titleBar) || (layout.drawer && !dockNavigation) || (layout.sheet && !layout.companion) || layout.toggleInspector
  return <NarrowShell.Provider value={narrow}><div ref={root} className={['ac-WorkspaceShell', className].filter(Boolean).join(' ')}
    data-ac="WorkspaceShell" data-theme={theme} data-density={density} data-layout={preset}
    data-measured={width === undefined ? undefined : ''} data-narrow={narrow ? '' : undefined} {...swipe}>
    {domainBar}
    {title && <Inline gap="tight" wrap={false} className="ac-WorkspaceShell-title">
      {layout.drawer && !dockNavigation && trigger('sidebar', navigationLabel)}
      {titleBar}
      {layout.sheet && !layout.companion && trigger('inspector', detailsLabel)}
      {layout.toggleInspector && <Button size="sm" className="ac-WorkspaceShell-trigger"
        aria-expanded={!collapsed} onClick={() => collapse(!collapsed)}>
        {collapsed ? detailsLabel : labels?.hideInspector ?? 'Hide inspector'}
      </Button>}
    </Inline>}
    <Inline gap="none" align="stretch" wrap={false} className="ac-WorkspaceShell-body">
      {layout.rail === 'side' && rail}
      <div className="ac-WorkspaceShell-content">
        <SplitLayout {...split} persistKey={layout.persistKey} fixed={layout.fixed} collapsed={narrow}
          left={layout.left || layout.rememberLeft ? side('sidebar', sidebar) : undefined}
          right={side('inspector', details)} hideRight={!layout.right} wrapSide={(side, parts) =>
            <Inline as={Main === 'main' ? 'aside' : 'div'} gap="none" align="stretch" wrap={false}
              data-pane={side} className="ac-WorkspaceShell-side"
              aria-label={Main === 'main' ? (side === 'left' ? navigationLabel : detailsLabel) : undefined}>
              {parts}
            </Inline>}>
          <Main key="main" ref={trackMain} className="ac-WorkspaceShell-pane"
            data-pane="main" tabIndex={0}>
            {layout.properties && inlineProperties}
            {children}
            {narrow && !layout.modal && pane === 'inspector' &&
              <div className="ac-WorkspaceShell-clearance" aria-hidden="true" />}
          </Main>
        </SplitLayout>
      </div>
    </Inline>
    {present(statusBar) && <Inline gap="tight" wrap={false} className="ac-WorkspaceShell-status">{statusBar}</Inline>}
    {narrow && <div className="ac-WorkspaceShell-dock" ref={dock}>
      {layout.rail === 'bottom' && <RailPlacement.Provider value="bottom">{rail}</RailPlacement.Provider>}
      {layout.companion && (dockNavigation || layout.sheet || present(companionBar)) &&
        <Inline gap="tight" wrap={false} className="ac-WorkspaceShell-companion" role="region" aria-label={navigationLabel + ' / ' + detailsLabel}>
        {dockNavigation && trigger('sidebar', navigationLabel)}
        {layout.sheet && trigger('inspector', detailsLabel)}
        {companionBar}
      </Inline>}
      <div className="ac-WorkspaceShell-safe" aria-hidden="true" />
    </div>}
    {pane === 'sidebar' && <Drawer open side="left" title={navigationLabel} closeLabel={labels?.backToMain}
      className={preset === 'workbench' ? undefined : 'ac-WorkspaceShell-navigation'} onOpenChange={() => show('main')}>
      {layout.rail === 'drawer' && <RailPlacement.Provider value="top">{rail}</RailPlacement.Provider>}
      {sidebar}
    </Drawer>}
    {pane === 'inspector' && <BottomSheet open ref={setSheet} modal={layout.modal}
      className={layout.modal ? undefined : 'ac-WorkspaceShell-comparison'}
      title={detailsLabel} closeLabel={labels?.backToMain} onOpenChange={() => show('main')}
      defaultDetent={layout.modal ? 'full' : 'half'} detents={layout.modal ? ['half', 'full'] : ['peek', 'half', 'full']}>
      {layout.companion && inlineProperties}
      {details}
    </BottomSheet>}
  </div></NarrowShell.Provider>
})
WorkspaceShell.displayName = 'WorkspaceShell'
