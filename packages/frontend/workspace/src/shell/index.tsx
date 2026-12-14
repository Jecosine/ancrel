import * as React from 'react'
import { BottomSheet, Drawer } from '@ancrel/ui'
import { NarrowShell, RailPlacement } from '../narrow.js'
import { useSheetDock } from './dock.js'
import { useNavigationSwipe } from './swipe.js'
import { SplitLayout } from '../split/index.js'
import type { ResponsiveWorkspaceShellProps, WorkspaceShellProps, ShellPane } from './types.js'

function focusPane(pane: HTMLElement) {
  const candidates = pane.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable="false"])',
  )
  for (const element of candidates) {
    if (element.hasAttribute('tabindex') && element.tabIndex < 0) continue
    if (element.closest('[hidden], [inert]') || element.matches(':disabled')) continue
    element.focus()
    if (pane.ownerDocument.activeElement === element) return
  }
  pane.focus()
}

export const WorkspaceShell:
  React.ForwardRefExoticComponent<ResponsiveWorkspaceShellProps & React.RefAttributes<HTMLDivElement>> &
  React.ForwardRefExoticComponent<WorkspaceShellProps & React.RefAttributes<HTMLDivElement>> =
  React.forwardRef<HTMLDivElement, ResponsiveWorkspaceShellProps>(function WorkspaceShell(
  { titleBar, rail, sidebar, children, inspector, statusBar, split, theme, density, className,
    mainAs: Main = 'main', narrowBreakpoint = 768, narrowPane, defaultNarrowPane = 'main',
    onNarrowPaneChange, labels, narrowLayout = 'legacy', inlineProperties, companionBar },
  ref,
) {
  const root = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => root.current!, [])
  const responsive = narrowLayout !== 'legacy'
  const active = React.useRef<HTMLElement>(null)
  // Keep fallback CSS until the first measured layout commits. Removing it
  // earlier gives a narrow WebKit viewport a transient three-column layout.
  const [measuredNarrow, setNarrow] = React.useState<boolean>()
  const narrow = measuredNarrow ?? false
  const observed = React.useRef<boolean | undefined>(undefined)
  React.useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const shell = root.current!
    // A nested editor or transcript may own the scrollport. Track it without
    // forcing layout on every descendant of a long document.
    let scroller: Element | null = null
    function remember(event: Event) {
      if (event.target instanceof Element && active.current?.contains(event.target)) scroller = event.target
    }
    if (responsive) shell.addEventListener('scroll', remember, true)
    let frame: number | undefined
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width < narrowBreakpoint
      if (observed.current === next) return
      const initialWide = observed.current === undefined && !next
      observed.current = next
      if (frame !== undefined) cancelAnimationFrame(frame)
      const main = active.current
      if (!responsive || !main || initialWide) {
        setNarrow(next)
        return
      }
      const focus = main.ownerDocument.activeElement
      const offsets = new Map<Element, number>([[main, main.scrollTop]])
      if (scroller && main.contains(scroller)) offsets.set(scroller, scroller.scrollTop)
      for (let parent = main.parentElement; parent; parent = parent.parentElement) {
        if (parent.scrollTop) offsets.set(parent, parent.scrollTop)
      }
      setNarrow(next)
      // WebKit may reveal an offscreen editor after layout. Restore prose
      // too, but respect a deliberate focus change during those two frames.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (main.ownerDocument.activeElement !== focus || !main.isConnected) return
          for (const [node, top] of offsets) {
            if (node.isConnected && node.scrollTop !== top) node.scrollTop = top
          }
        })
      })
    })
    observer.observe(shell)
    return () => {
      observer.disconnect()
      shell.removeEventListener('scroll', remember, true)
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [narrowBreakpoint, responsive])

  const folded = responsive && narrow
  const studio = narrowLayout === 'studio'
  const editorial = narrowLayout === 'editorial'
  const workbench = narrowLayout === 'workbench'
  const present = (slot: React.ReactNode) => slot != null && (!responsive || typeof slot !== 'boolean')
  const hasNavigation = present(sidebar) || ((studio || editorial) && present(rail))
  const [localPane, setLocalPane] = React.useState(defaultNarrowPane)
  const requested = narrowPane ?? localPane
  const pane = (requested === 'sidebar' && !hasNavigation) || (requested === 'inspector' && !present(inspector))
    ? 'main' : requested
  const sidebarTrigger = React.useRef<HTMLButtonElement>(null)
  const inspectorTrigger = React.useRef<HTMLButtonElement>(null)
  const previous = React.useRef<ShellPane | null>(null)
  React.useEffect(() => {
    const from = previous.current
    previous.current = narrow ? pane : null
    if (responsive) {
      // The overlay restores its opener, unless the opener went away.
      const main = active.current
      if (main && from && from !== 'main' && (!narrow || pane === 'main') &&
          main.ownerDocument.activeElement === main.ownerDocument.body) main.focus({ preventScroll: true })
      return
    }
    if (!narrow || !from || from === pane || !active.current) return
    const trigger = from === 'sidebar' ? sidebarTrigger.current : inspectorTrigger.current
    if (pane === 'main' && trigger) trigger.focus()
    else focusPane(active.current)
  }, [narrow, pane, responsive])

  function show(next: ShellPane) {
    if (narrowPane === undefined) setLocalPane(next)
    onNarrowPaneChange?.(next)
  }

  const { dock, setSheet } = useSheetDock(root, folded && !studio && pane === 'inspector')
  const swipe = useNavigationSwipe(folded && (studio || editorial) && hasNavigation, pane, show)
  const top = Main === 'main'
  // Only legacy replaces the center pane when switching to a narrow layout.
  const trackMain = React.useCallback((node: HTMLElement | null) => { active.current = node }, [])
  const trackPane = narrow && !responsive ? trackMain : undefined
  const main = <Main ref={responsive ? trackMain : trackPane}
    className="ac-WorkspaceShell-pane" data-pane="main" data-continuous={responsive || undefined} tabIndex={0}>
    {folded && workbench && inlineProperties}
    {children}
    {folded && !studio && pane === 'inspector' && <div className="ac-WorkspaceShell-clearance" aria-hidden="true" />}
  </Main>
  function side(name: 'sidebar' | 'inspector', content: React.ReactNode) {
    if (!present(content)) return undefined
    // An embedded shell sits inside a host landmark, so its side panes stay plain containers.
    const Pane = narrow && top ? 'aside' : 'div'
    return <Pane ref={trackPane}
      className="ac-WorkspaceShell-pane" data-pane={name} aria-label={narrow && top ? name : undefined} tabIndex={0}>{content}</Pane>
  }
  const left = side('sidebar', sidebar)
  const right = side('inspector', inspector)
  const controls = narrow && !responsive && (left || right)
  const navigationLabel = labels?.showSidebar ?? (editorial ? 'Contents' : 'Show sidebar')
  const detailsLabel = labels?.showInspector ?? (editorial ? 'Details' : 'Show inspector')
  function trigger(name: 'sidebar' | 'inspector', label: string) {
    return <button className="ac-WorkspaceShell-trigger" type="button" aria-haspopup="dialog"
      aria-expanded={pane === name} onClick={event => {
        event.currentTarget.focus()
        show(pane === name ? 'main' : name)
      }}>{label}</button>
  }
  const navigation = folded && hasNavigation && trigger('sidebar', navigationLabel)
  const details = folded && right && trigger('inspector', detailsLabel)
  const status = statusBar != null && <div className="ac-WorkspaceShell-status">{statusBar}</div>
  return <NarrowShell.Provider value={narrow}><div ref={root} className={['ac-WorkspaceShell', className].filter(Boolean).join(' ')}
    data-ac="WorkspaceShell" data-theme={theme} data-density={density}
    data-measured={measuredNarrow === undefined ? undefined : ''}
    data-ac-touch={narrow ? 'auto' : undefined} data-layout={folded ? narrowLayout : undefined} {...swipe}>
    {(titleBar != null || controls || navigation || (!editorial && details)) && <div className="ac-WorkspaceShell-title">
      {navigation}
      {titleBar}
      {!editorial && details}
      {controls && (pane === 'main' ? <>
        {left && <button className="ac-WorkspaceShell-trigger" ref={sidebarTrigger} type="button"
          onClick={() => show('sidebar')}>{labels?.showSidebar ?? 'Show sidebar'}</button>}
        {right && <button className="ac-WorkspaceShell-trigger" ref={inspectorTrigger} type="button"
          onClick={() => show('inspector')}>{labels?.showInspector ?? 'Show inspector'}</button>}
      </> : <button className="ac-WorkspaceShell-trigger" type="button"
        onClick={() => show('main')}>{labels?.backToMain ?? 'Back to main'}</button>)}
    </div>}
    <div className="ac-WorkspaceShell-body">
      {!folded && rail}
      <div className="ac-WorkspaceShell-content" data-continuous={responsive || undefined}>
        {narrow && !responsive ? { main, sidebar: left, inspector: right }[pane]
          : <SplitLayout {...split} collapsed={folded} left={left} right={right} wrapSide={(side, parts) =>
            top
              ? <aside data-pane={side} className="ac-WorkspaceShell-side" aria-label={side === 'left' ? 'sidebar' : 'inspector'}>{parts}</aside>
              : <div data-pane={side} className="ac-WorkspaceShell-side">{parts}</div>}>{main}</SplitLayout>}
      </div>
    </div>
    {status}
    {folded && <div className="ac-WorkspaceShell-dock" ref={dock}>
      {workbench && <RailPlacement.Provider value="bottom">{rail}</RailPlacement.Provider>}
      {editorial && (details || companionBar != null) && <div className="ac-WorkspaceShell-companion">
        {details}{companionBar}
      </div>}
      <div className="ac-WorkspaceShell-safe" aria-hidden="true" />
    </div>}
    {folded && pane === 'sidebar' && <Drawer open side="left" title={navigationLabel} data-ac-close-label={labels?.backToMain}
      className={workbench ? undefined : 'ac-WorkspaceShell-navigation'} onOpenChange={() => show('main')}>
      {workbench ? sidebar : <div className="ac-WorkspaceShell-menu">
        <RailPlacement.Provider value="top">{rail}</RailPlacement.Provider>
        {sidebar}
      </div>}
    </Drawer>}
    {folded && pane === 'inspector' && <BottomSheet open ref={setSheet} modal={studio}
      className={studio ? undefined : 'ac-WorkspaceShell-comparison'}
      title={detailsLabel} closeLabel={labels?.backToMain} onOpenChange={() => show('main')}
      defaultDetent={studio ? 'full' : 'half'} detents={studio ? ['half', 'full'] : ['peek', 'half', 'full']}>
      {inspector}
    </BottomSheet>}
  </div></NarrowShell.Provider>
})
WorkspaceShell.displayName = 'WorkspaceShell'
