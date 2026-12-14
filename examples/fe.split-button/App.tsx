'use client'

import { useState } from 'react'
import { SplitButton } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [target, setTarget] = useState('No build queued')
  return <>
    <SplitButton variant="primary" menuLabel="Other build targets" onClick={() => setTarget('Linux queued')}
      items={[
        { id: 'mac', label: 'Build for macOS', onSelect: () => setTarget('macOS queued') },
        { id: 'win', label: 'Build for Windows', onSelect: () => setTarget('Windows queued') },
      ]}>Build for Linux</SplitButton>
    <output>{target}</output>
  </>
}
