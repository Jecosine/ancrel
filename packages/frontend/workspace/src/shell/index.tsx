import * as React from 'react'
import { SplitLayout } from '../split/index.js'
import type { WorkspaceShellProps, ShellPane } from './types.js'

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

export const WorkspaceShell = React.forwardRef<HTMLDivElement, WorkspaceShellProps>(function WorkspaceShell(
  { titleBar, rail, sidebar, children, inspector, statusBar, split, theme, density, className,
    mainAs: Main = 'main', narrowBreakpoint = 768, narrowPane, defaultNarrowPane = 'main',
    onNarrowPaneChange, labels },
  ref,
) {
  const root = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => root.current!, [])
  const [narrow, setNarrow] = React.useState(false)
  React.useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < narrowBreakpoint))
    observer.observe(root.current!)
    return () => observer.disconnect()
  }, [narrowBreakpoint])

  const [localPane, setLocalPane] = React.useState(defaultNarrowPane)
  const requested = narrowPane ?? localPane
  const pane = (requested === 'sidebar' && sidebar == null) || (requested === 'inspector' && inspector == null)
    ? 'main' : requested
  const active = React.useRef<HTMLElement>(null)
  const sidebarTrigger = React.useRef<HTMLButtonElement>(null)
  const inspectorTrigger = React.useRef<HTMLButtonElement>(null)
  const previous = React.useRef<ShellPane | null>(null)
  React.useEffect(() => {
    const from = previous.current
    previous.current = narrow ? pane : null
    if (!narrow || !from || from === pane || !active.current) return
    const trigger = from === 'sidebar' ? sidebarTrigger.current : inspectorTrigger.current
    if (pane === 'main' && trigger) trigger.focus()
    else focusPane(active.current)
  }, [narrow, pane])

  function show(next: ShellPane) {
    if (narrowPane === undefined) setLocalPane(next)
    onNarrowPaneChange?.(next)
  }

  const top = Main === 'main'
  // Only the visible pane mounts in narrow mode.
  const trackPane = narrow ? (node: HTMLElement | null) => { active.current = node } : undefined
  const main = <Main ref={trackPane}
    className="ac-WorkspaceShell-pane" data-pane="main" tabIndex={0}>{children}</Main>
  function side(name: 'sidebar' | 'inspector', content: React.ReactNode) {
    if (content == null) return undefined
    // An embedded shell sits inside a host landmark, so its side panes stay plain containers.
    const Pane = narrow && top ? 'aside' : 'div'
    return <Pane ref={trackPane}
      className="ac-WorkspaceShell-pane" data-pane={name} aria-label={narrow && top ? name : undefined} tabIndex={0}>{content}</Pane>
  }
  const left = side('sidebar', sidebar)
  const right = side('inspector', inspector)
  const controls = narrow && (left || right)
  return <div ref={root} className={['ac-WorkspaceShell', className].filter(Boolean).join(' ')}
    data-ac="WorkspaceShell" data-theme={theme} data-density={density}>
    {(titleBar != null || controls) && <div className="ac-WorkspaceShell-title">
      {titleBar}
      {controls && (pane === 'main' ? <>
        {left && <button className="ac-WorkspaceShell-trigger" ref={sidebarTrigger} type="button"
          onClick={() => show('sidebar')}>{labels?.showSidebar ?? 'Show sidebar'}</button>}
        {right && <button className="ac-WorkspaceShell-trigger" ref={inspectorTrigger} type="button"
          onClick={() => show('inspector')}>{labels?.showInspector ?? 'Show inspector'}</button>}
      </> : <button className="ac-WorkspaceShell-trigger" type="button"
        onClick={() => show('main')}>{labels?.backToMain ?? 'Back to main'}</button>)}
    </div>}
    <div className="ac-WorkspaceShell-body">
      {rail}
      <div className="ac-WorkspaceShell-content">
        {narrow ? { main, sidebar: left, inspector: right }[pane]
          : <SplitLayout {...split} left={left} right={right} wrapSide={(side, parts) =>
            top
              ? <aside data-pane={side} className="ac-WorkspaceShell-side" aria-label={side === 'left' ? 'sidebar' : 'inspector'}>{parts}</aside>
              : <div data-pane={side} className="ac-WorkspaceShell-side">{parts}</div>}>{main}</SplitLayout>}
      </div>
    </div>
    {statusBar != null && <div className="ac-WorkspaceShell-status">{statusBar}</div>}
  </div>
})
WorkspaceShell.displayName = 'WorkspaceShell'
