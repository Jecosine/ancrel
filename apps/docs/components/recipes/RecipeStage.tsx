'use client'

import dynamic from 'next/dynamic'
import { useState, type ComponentType } from 'react'
import { ACCENTS, APPEARANCES, DENSITIES, THEMES, cssVar, type Accent, type Appearance, type Density } from '@ancrel/tokens'
import { CodeBlock, Disclosure, Field, Grid, Select, Stack, Surface } from '@ancrel/ui'

const presets: Record<string, { View: ComponentType; appearance: Appearance; density: Density; accent: Accent }> = {
  'DevicePanel.tsx': {
    View: dynamic(() => import('./DevicePanel').then(module => module.DevicePanel)), appearance: 'soft', density: 'spacious', accent: 'teal',
  },
  'Companion.tsx': {
    View: dynamic(() => import('./Companion').then(module => module.Companion)), appearance: 'soft', density: 'spacious', accent: 'teal',
  },
  'Workbench.tsx': {
    View: dynamic(() => import('./Workbench').then(module => module.Workbench)), appearance: 'crisp', density: 'comfortable', accent: 'mono',
  },
  'StudyCard.tsx': {
    View: dynamic(() => import('./StudyCard').then(module => module.StudyCard)), appearance: 'soft', density: 'spacious', accent: 'indigo',
  },
}

export function RecipeStage({ filename, source }: { filename: string; source: string }) {
  const { View, appearance, density, accent } = presets[filename]
  const [axes, setAxes] = useState({ appearance, density, accent, theme: 'light' })
  function picker(key: keyof typeof axes, label: string, values: readonly string[]) {
    return <Field label={label}>
      <Select size="sm" value={axes[key]} options={values.map(value => ({ value, label: value }))}
        onChange={event => setAxes({ ...axes, [key]: event.target.value })} />
    </Field>
  }

  const attributes = Object.entries(axes).map(([key, value]) => 'data-' + key + '="' + value + '"').join(' ')
  const code = `${source.trimEnd()}

export default function App() {
  return <Stack ${attributes}
    align="center" style={{ color: cssVar('sys.ink.primary') }}>
    <${filename.slice(0, -4)} />
  </Stack>
}`
  return <Stack>
    <Surface data-recipe={filename} data-theme={axes.theme} tone="canvas" padding="snug"
      style={{ color: cssVar('sys.ink.primary') }}>
      <Stack>
        <Grid role="group" aria-label="外观设置" gap="snug">
          <Grid columns={2} gap="snug">
            {picker('appearance', 'Appearance', APPEARANCES)}
            {picker('density', 'Density', DENSITIES)}
          </Grid>
          <Grid columns={2} gap="snug">
            {picker('accent', 'Accent', ACCENTS)}
            {picker('theme', 'Theme', THEMES)}
          </Grid>
        </Grid>
        <Stack data-appearance={axes.appearance} data-density={axes.density} data-accent={axes.accent}
          data-theme={axes.theme} align="center" padding="tight">
          <View />
        </Stack>
      </Stack>
    </Surface>
    <Disclosure summary="查看并复制 TSX">
      <CodeBlock filename={filename} code={code} language="tsx" tone="contrast" />
    </Disclosure>
  </Stack>
}
