'use client'

import { useState } from 'react'
import { Bookmark, Code, Layers, LayoutGrid, SlidersHorizontal, Upload } from '@ancrel/icons'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import './example.css'
import { ActivityRail, type ActivityRailItem } from '@ancrel/workspace'

const sections = {
  overview: { title: 'Overview', summary: 'atlas-api is deployed to eu-central-1 and us-east-1. The last build passed in 2m 14s.' },
  deployments: { title: 'Deployments', summary: '121 deployments in the last 30 days. 3 are waiting for approval.' },
  environments: { title: 'Environments', summary: 'Production, Staging and 4 preview environments.' },
  logs: { title: 'Logs', summary: 'New output since your last visit: 2 build logs and 1 runtime error.' },
  saved: { title: 'Saved', summary: '2 saved views: Failed builds and Slow deploys.' },
} as const

type SectionId = keyof typeof sections

const items: ActivityRailItem[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid className="ac-RailExample-icon" /> },
  { id: 'deployments', label: 'Deployments', icon: <Upload className="ac-RailExample-icon" />, badge: 121 },
  { id: 'environments', label: 'Environments', icon: <Layers className="ac-RailExample-icon" /> },
  { id: 'logs', label: 'Logs', icon: <Code className="ac-RailExample-icon" />, badge: 'dot' },
  { id: 'saved', label: 'Saved', icon: <Bookmark className="ac-RailExample-icon" /> },
  { id: 'settings', label: 'Settings', icon: <SlidersHorizontal className="ac-RailExample-icon" />, disabled: true },
]

export default function App() {
  const [page, setPage] = useState<SectionId>('overview')
  const section = sections[page]
  return <div className="ac-RailExample">
    <ActivityRail aria-label="Project pages" selectedId={page} onSelect={id => setPage(id as SectionId)} items={items} />
    <section className="ac-RailExample-detail" aria-labelledby="rail-example-title">
      <h2 id="rail-example-title">{section.title}</h2>
      <p>{section.summary}</p>
    </section>
  </div>
}
