'use client'

import { useState } from 'react'
import { DomainBar } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

export default function App() {
  const [active, setActive] = useState('builds')
  return <>
    <DomainBar aria-label="Project areas" brand={<strong>Atlas</strong>} meta="main" activeId={active}
      items={[
        { id: 'builds', label: 'Builds', onSelect: setActive },
        { id: 'runs', label: 'Test runs', onSelect: setActive },
      ]} />
    <output>{active === 'builds' ? 'Build 1284 passed' : '42 tests passed'}</output>
  </>
}
