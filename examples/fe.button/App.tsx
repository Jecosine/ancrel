'use client'

import { useEffect, useState } from 'react'
import { Button } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  useEffect(() => {
    if (state !== 'saving') return
    const timer = setTimeout(() => setState('saved'), 1000)
    return () => clearTimeout(timer)
  }, [state])

  return (
    <section aria-label="Draft actions">
      <Button variant="primary" loading={state === 'saving'} loadingLabel="Saving draft"
        onClick={() => setState('saving')}>Save draft</Button>
      <p role="status">{state === 'saved' ? 'Draft saved' : ''}</p>
    </section>
  )
}
