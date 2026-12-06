'use client'

import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { cssVar, type Theme } from '@ancrel/tokens'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const panel = {
  backgroundColor: cssVar('sys.surface.panel'),
  color: cssVar('sys.ink.primary'),
  padding: cssVar('sys.space.inset'),
  fontFamily: cssVar('sys.type.family.sans'),
}

export default function App() {
  const [theme, setTheme] = useState<Theme>('dark')
  return (
    <section aria-label="Workspace" data-density="comfortable" style={panel}>
      <h2>Workspace</h2>
      <p>This panel follows the page theme at comfortable density.</p>
      <section aria-label="Local preview" data-theme={theme} data-density="compact" style={panel}>
        <h3>Local preview</h3>
        <p>Preview theme: {theme}</p>
        <Button size="sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          Switch preview theme
        </Button>
      </section>
    </section>
  )
}
