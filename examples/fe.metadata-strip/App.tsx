'use client'

import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { MetadataStrip } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

export default function App() {
  const [inspect, setInspect] = useState(false)
  return <>
    <Button aria-pressed={inspect} onClick={() => setInspect(!inspect)}>Inspector layout</Button>
    <MetadataStrip variant={inspect ? 'inspector' : 'inline'} items={[
      { id: 'package', label: 'Package', value: '@ancrel/ui' },
      { id: 'checks', label: 'Build', value: 'Passed', tone: 'success' },
    ]} importSnippet="import { Button } from '@ancrel/ui'" />
  </>
}
