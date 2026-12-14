'use client'

import { useEffect, useState } from 'react'
import { Button } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import './example.css'

export default function App() {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [scope, setScope] = useState<'page' | 'document'>('page')
  useEffect(() => {
    if (state !== 'saving') return
    const timer = setTimeout(() => setState('saved'), 1000)
    return () => clearTimeout(timer)
  }, [state])

  return (
    <section aria-label="Draft actions">
      <p>Release notes · {scope === 'page' ? 'this page only' : 'the whole document'}</p>
      <div className="ac-ButtonExample-actions">
        <div className="ac-ButtonGroup" role="group" aria-label="Save scope">
          <Button size="sm" aria-pressed={scope === 'page'} onClick={() => setScope('page')}>This page</Button>
          <Button size="sm" aria-pressed={scope === 'document'} onClick={() => setScope('document')}>Whole document</Button>
        </div>
        <Button variant="ghost" onClick={() => setState('idle')}>Discard changes</Button>
        <Button variant="primary" loading={state === 'saving'} loadingLabel="Saving draft"
          onClick={() => setState('saving')}>Save draft</Button>
      </div>
      <p role="status">{state === 'saved' ? 'Draft saved' : ''}</p>
    </section>
  )
}
