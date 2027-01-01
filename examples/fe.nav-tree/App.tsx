'use client'

import { useState } from 'react'
import { PanelLeft } from '@ancrel/icons'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import './example.css'
import { NavTree, type NavTreeNode } from '@ancrel/workspace'

const overviewIcon = <PanelLeft size={14} />

const pages = {
  overview: { title: 'Overview', path: '/docs/', summary: 'Release snapshot entry point, installation matrix and package boundaries.' },
  field: { title: 'Field', path: '/docs/frontend/field/', summary: 'Associates form labels, helper descriptions and validation errors through ARIA ids.' },
  tabs: { title: 'Tabs', path: '/docs/frontend/tabs/', summary: 'Switches local views inside a recessed track using elevated segmented cards.' },
  'nav-tree': { title: 'NavTree', path: '/docs/frontend/nav-tree/', summary: 'Renders nested disclosure groups with a coaxial 1px guide rail and detached soft selection pills.' },
  'workspace-shell': { title: 'WorkspaceShell', path: '/docs/frontend/workspace-shell/', summary: 'Composes title bar, rail, sidebar, main canvas, inspector and status bar.' },
  'task-runtime': { title: 'Task Runtime', path: '/docs/backend/task-runtime/', summary: 'Single-node durable execution queue with leased heartbeats and replayable events.' },
} as const

type PageId = keyof typeof pages

const nodes: NavTreeNode[] = [
  { id: 'overview', label: 'Overview', href: '#nav-tree-example-title', icon: overviewIcon },
  {
    id: 'frontend',
    label: 'Frontend',
    count: 4,
    defaultOpen: true,
    children: [
      {
        id: 'ui',
        label: 'UI',
        count: 2,
        children: [
          { id: 'field', label: 'Field', href: '#nav-tree-example-title' },
          { id: 'tabs', label: 'Tabs', href: '#nav-tree-example-title' },
        ],
      },
      {
        id: 'workspace',
        label: 'Workspace',
        count: 2,
        children: [
          { id: 'nav-tree', label: 'NavTree', href: '#nav-tree-example-title' },
          { id: 'workspace-shell', label: 'WorkspaceShell', href: '#nav-tree-example-title' },
        ],
      },
    ],
  },
  {
    id: 'backend',
    label: 'Backend',
    count: 1,
    children: [
      { id: 'task-runtime', label: 'Task Runtime', href: '#nav-tree-example-title' },
    ],
  },
]

export default function App() {
  const [active, setActive] = useState<PageId>('field')
  const current = pages[active]
  return (
    <div className="ac-NavTreeExample">
      <NavTree
        aria-label="Documentation sections"
        heading="Documentation"
        className="ac-NavTreeExample-tree"
        nodes={nodes}
        activeId={active}
        onSelect={(id, event) => {
          event.preventDefault()
          if (id in pages) setActive(id as PageId)
        }}
      />
      <section className="ac-NavTreeExample-detail" aria-labelledby="nav-tree-example-title">
        <span className="ac-NavTreeExample-path">{current.path}</span>
        <h2 id="nav-tree-example-title">{current.title}</h2>
        <p>{current.summary}</p>
      </section>
    </div>
  )
}
