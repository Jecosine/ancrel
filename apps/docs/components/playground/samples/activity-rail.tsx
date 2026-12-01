import { useState } from 'react'
import { ActivityRail } from '@ancrel/workspace'

export function Sample({ showLabels }: { showLabels: boolean }) {
  const [page, setPage] = useState('Overview')
  return <ActivityRail aria-label="Project pages" showLabels={showLabels} selectedId={page}
    onSelect={setPage} items={[
      { id: 'Overview', label: 'Overview', icon: '▦' },
      { id: 'History', label: 'History', icon: '◷' },
    ]} />
}
