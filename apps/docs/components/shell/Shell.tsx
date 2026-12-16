'use client'

import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { DomainBar, WorkspaceShell, PageOutline, type PageOutlineItem } from '@ancrel/workspace'
import { Inline, BottomSheet, Button, IconButton } from '@ancrel/ui'
import { release, releaseHref } from '@/lib/paths'
import { Mark } from './Mark'
import { Icon } from './Icons'
import { Search } from './Search'

const sections = {
  Docs: '', Components: 'docs/frontend/workspace-shell/', Backend: 'docs/backend/task-runtime/',
  Catalog: 'docs/catalog/', Playground: 'playground/fe.button/', Tokens: 'tokens/',
}
export type Section = keyof typeof sections
function Preferences() {
  const [light, setLight] = useState(false)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    setLight(document.documentElement.dataset.theme === 'light')
    setCompact(document.documentElement.dataset.density === 'compact')
  }, [])
  function change(key: 'theme' | 'density', value: string) {
    document.documentElement.dataset[key] = value
    try { localStorage.setItem('ac-docs:' + key, value) } catch { /* Preferences still apply for this visit. */ }
    if (key === 'theme') setLight(value === 'light')
    else setCompact(value === 'compact')
  }
  const themeAction = light ? 'Switch to dark theme' : 'Switch to light theme'
  return <>
    <IconButton icon={<Icon name="Theme" />} size="sm" aria-label={themeAction} title={themeAction}
      onClick={() => change('theme', light ? 'dark' : 'light')} />
    <IconButton icon={<Icon name="Density" />} size="sm" aria-label="Compact density" title="Compact density" pressed={compact}
      onClick={() => change('density', compact ? 'comfortable' : 'compact')} />
  </>
}

function Companion({ metadata }: { metadata?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <Inline justify="between" wrap={false} className="ac-docs-companion">
    {metadata && <>
      <Button size="sm" variant="ghost" aria-haspopup="dialog" aria-expanded={open} onClick={event => {
        // WebKit leaves the previous control focused on pointer activation.
        event.currentTarget.focus({ preventScroll: true })
        setOpen(true)
      }}>Package details</Button>
      <BottomSheet open={open} onOpenChange={setOpen} title="Package details">{metadata}</BottomSheet>
    </>}
    {!metadata && <span>v{release}</span>}
  </Inline>
}

export function Shell({ children, sidebar, inspector, section, metadata }: {
  children: ReactNode; sidebar: ReactNode; inspector?: ReactNode; section: Section; metadata?: ReactNode
}) {
  const main = useRef<HTMLElement>(null)
  const [headings, setHeadings] = useState<PageOutlineItem[]>([])
  useEffect(() => {
    if (inspector) return
    // Only article headings participate. Embedded demos own their own navigation.
    const nodes = main.current!.querySelectorAll<HTMLElement>(
      ':scope > article > h2, :scope > article > section > h2, :scope > article > section > header > h2, :scope > article > ol > li > div > h2',
    )
    const used = new Set<string>()
    setHeadings(Array.from(nodes, node => {
      const title = node.textContent!.trim()
      const base = node.id || title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
      let id = base
      for (let n = 2; used.has(id); n++) id = base + '-' + n
      used.add(id)
      node.id = id
      return { title, id }
    }))
  }, [children, inspector])
  const items = Object.entries(sections).map(([label, path]) => ({ id: label, label, href: releaseHref(path) }))
  return <WorkspaceShell className="ac-docs-shell" preset="editorial" mainRef={main}
    domainBar={<DomainBar aria-label="Workspace" items={items} activeId={section}
      brand={<a href={releaseHref()} aria-label="Ancrel" className="ac-docs-brand"><Mark /><strong>Ancrel</strong></a>}
      meta={<span className="ac-docs-version">v{release}</span>}
      search={<Search />} actions={<><Preferences />
        <a className="ac-docs-github" href="https://github.com/Jecosine/ancrel" aria-label="GitHub">
          <svg viewBox="0 0 24 24" className="ac-docs-icon" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M9 21v-3c-4 1-4-2-6-2m12 5v-4c0-1-.3-1.6-1-2 4-.5 6-2 6-6 0-1.4-.5-2.6-1.5-3.5.3-1 .2-2-.1-3-1.4 0-2.6.6-3.6 1.3a12 12 0 0 0-5.6 0C8 3 7 2.5 5.6 2.5c-.3 1-.4 2-.1 3C4.5 6.4 4 7.6 4 9c0 4 2 5.5 6 6-.7.4-1 1-1 2v2" />
          </svg>
        </a></>} />}
    sidebar={<div className="ac-docs-sidebar">{sidebar}</div>}
    outline={headings.length >= 2 ? <PageOutline items={headings} scrollRoot={main} offset={32} /> : undefined}
    inspector={inspector} companionBar={<Companion metadata={metadata} />}
    labels={{ showSidebar: 'Contents', showInspector: 'Details', backToMain: 'Back to page' }}>
    {children}
  </WorkspaceShell>
}
