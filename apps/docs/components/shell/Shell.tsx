'use client'

import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { ActivityRail, WorkspaceShell, type NarrowLayout } from '@ancrel/workspace'
import { IconButton } from '@ancrel/ui'
import { release, releaseHref } from '@/lib/paths'
import { Mark } from './Mark'
import { Icon } from './Icons'
import { Search } from './Search'

const sections = { Docs: '', Catalog: 'docs/catalog/', Tokens: 'tokens/', Playground: 'playground/fe.button/', Showcase: 'showcase/build-log/' }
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
  return <>
    <IconButton icon={<Icon name="Theme" />} size="sm" aria-label="Light theme" title="Light theme" pressed={light}
      onClick={() => change('theme', light ? 'dark' : 'light')} />
    <IconButton icon={<Icon name="Density" />} size="sm" aria-label="Compact density" title="Compact density" pressed={compact}
      onClick={() => change('density', compact ? 'comfortable' : 'compact')} />
  </>
}

export function Shell({ children, sidebar, inspector, section }: {
  children: ReactNode; sidebar: ReactNode; inspector: ReactNode; section: Section
}) {
  const [layout, setLayout] = useState<NarrowLayout>('editorial')
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('narrowLayout')
    if (value === 'legacy' || value === 'workbench' || value === 'studio' || value === 'editorial') setLayout(value)
  }, [])
  const items = (Object.keys(sections) as Section[]).map(label => ({
    id: label, label, icon: <Icon name={label} />, href: releaseHref(sections[label]),
  }))
  return <WorkspaceShell className="ac-docs-shell" narrowLayout={layout}
    companionBar={<footer className="ac-docs-companion">Ancrel · v{release}</footer>} split={{
    persistKey: 'ac-docs:split', minCenterWidth: 360,
    leftConfig: { defaultWidth: 226, minWidth: 160, maxWidth: 380 },
    rightConfig: { defaultWidth: 242, minWidth: 170, maxWidth: 420 },
  }}
    titleBar={<header className="ac-docs-toolbar"><a href={releaseHref()} aria-label="Ancrel" className="ac-docs-brand">
      <Mark /><strong>Ancrel</strong></a><span className="ac-docs-product">Documentation</span>
      <span className="ac-docs-version">v{release}</span><div className="ac-docs-tools"><Search /><Preferences /></div></header>}
    rail={<ActivityRail aria-label="Workspace" items={items} selectedId={section} />}
    labels={{ showSidebar: 'Contents', showInspector: 'Details', backToMain: 'Back to page' }}
    sidebar={sidebar} inspector={inspector}>{children}</WorkspaceShell>
}
