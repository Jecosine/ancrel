'use client'

import { useState } from 'react'
import { Button, ChoiceGroup, Field, Select, Stack, Surface } from '@ancrel/ui'
import { ACCENTS, cssVar, type Theme } from '@ancrel/tokens'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [theme, setTheme] = useState<Theme>('dark')
  const [accent, setAccent] = useState('teal')
  return <Surface as="section" aria-label="Workspace" data-appearance="crisp" data-density="comfortable" data-accent="mono">
    <Stack>
      <strong>Workspace</strong>
      <Field label="Preview accent"><Select value={accent} onChange={e => setAccent(e.target.value)}
        options={ACCENTS.map(value => ({ value, label: value }))} /></Field>
      <Surface as="section" aria-label="Local preview" data-theme={theme} data-appearance="soft"
        data-density="compact" data-accent={accent} style={{ color: cssVar('sys.ink.primary') }}>
        <Stack>
          <strong>Preview theme: {theme}</strong>
          <ChoiceGroup aria-label="View" columns={2} defaultValue="list" options={[
            { value: 'list', label: 'List' }, { value: 'grid', label: 'Grid' },
          ]} />
          <Button variant="soft" tone="accent" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            Switch preview theme
          </Button>
        </Stack>
      </Surface>
    </Stack>
  </Surface>
}
