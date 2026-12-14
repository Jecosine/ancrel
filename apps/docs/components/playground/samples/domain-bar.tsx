import { useState } from 'react'
import { DomainBar } from '@ancrel/workspace'

export function Sample({ activeId, brand }: { activeId: string; brand: string }) {
  const [active, select] = useState(activeId)
  return <DomainBar brand={<strong>{brand}</strong>} activeId={active} aria-label="Atlas sections"
    items={['Guide', 'API'].map(id => ({ id, label: id, onSelect: select }))} />
}
