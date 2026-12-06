'use client'

import { useState, type ReactNode } from 'react'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import './example.css'
import { ActivityRail, type ActivityRailItem } from '@ancrel/workspace'

function icon(paths: ReactNode) {
  return <svg className="ac-RailExample-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths}</svg>
}

const sections = {
  overview: { title: 'Overview', summary: 'atlas-api is deployed to eu-central-1 and us-east-1. The last build passed in 2m 14s.' },
  deployments: { title: 'Deployments', summary: '121 deployments in the last 30 days. 3 are waiting for approval.' },
  environments: { title: 'Environments', summary: 'Production, Staging and 4 preview environments.' },
  logs: { title: 'Logs', summary: 'New output since your last visit: 2 build logs and 1 runtime error.' },
  saved: { title: 'Saved', summary: '2 saved views: Failed builds and Slow deploys.' },
} as const

type SectionId = keyof typeof sections

const items: ActivityRailItem[] = [
  { id: 'overview', label: 'Overview', icon: icon(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>) },
  { id: 'deployments', label: 'Deployments', icon: icon(<><path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></>), badge: 121 },
  { id: 'environments', label: 'Environments', icon: icon(<><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>) },
  { id: 'logs', label: 'Logs', icon: icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m7 9 3 3-3 3" /><path d="M12 15h5" /></>), badge: 'dot' },
  { id: 'saved', label: 'Saved', icon: icon(<path d="M6 4h12v17l-6-4-6 4V4Z" />) },
  { id: 'settings', label: 'Settings', icon: icon(<><path d="M4 7h10" /><path d="M18 7h2" /><circle cx="16" cy="7" r="2" /><path d="M4 17h2" /><path d="M10 17h10" /><circle cx="8" cy="17" r="2" /></>), disabled: true },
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
