'use client'

import { useEffect, useState } from 'react'
import { Button, Inline, Stack } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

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
      <Inline>
        <div className="ac-ButtonGroup" role="group" aria-label="Save scope">
          <Button size="sm" aria-pressed={scope === 'page'} onClick={() => setScope('page')}>This page</Button>
          <Button size="sm" aria-pressed={scope === 'document'} onClick={() => setScope('document')}>Whole document</Button>
        </div>
        <Button variant="ghost" onClick={() => setState('idle')}>Discard changes</Button>
        <Button variant="primary" loading={state === 'saving'} loadingLabel="Saving draft"
          onClick={() => setState('saving')}>Save draft</Button>
      </Inline>
      <p role="status">{state === 'saved' ? 'Draft saved' : ''}</p>
      <Stack data-appearance="soft" data-density="spacious" data-accent="teal">
        <Button variant="soft" tone="neutral" disabled={state === 'saving'} onClick={() => setState('idle')}>Reset status</Button>
        <Button variant="soft" tone="accent" fullWidth loading={state === 'saving'} loadingLabel="Saving"
          onClick={() => setState('saving')}>Save {scope === 'page' ? 'page' : 'document'}</Button>
      </Stack>
    </section>
  )
}
