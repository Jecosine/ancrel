import { useState } from 'react'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import { ActivityRail } from '@ancrel/workspace'

export default function App() {
  const [page, setPage] = useState('overview')
  return <ActivityRail aria-label="Project pages" selectedId={page} onSelect={setPage}
    items={[
      { id: 'overview', label: 'Overview', icon: '▦' },
      { id: 'updates', label: 'Updates', icon: '◷', badge: 121 },
      { id: 'saved', label: 'Saved', icon: '☆', badge: 'dot' },
    ]} />
}
