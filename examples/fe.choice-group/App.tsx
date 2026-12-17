'use client'

import { useState } from 'react'
import { ACCENTS } from '@ancrel/tokens'
import { ChoiceGroup, Field, Select, Stack, Surface } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const options = [
  { value: '静音', label: '静音' },
  { value: '消息', label: '消息' },
  { value: '电话', label: '电话', disabled: true },
]

export default function App() {
  const [accent, setAccent] = useState('teal')
  const [mode, setMode] = useState('消息')
  return <Stack data-accent={accent}>
    <Field label="强调色"><Select value={accent} onChange={e => setAccent(e.target.value)}
      options={ACCENTS.map(value => ({ value, label: value }))} /></Field>
    {['soft', 'crisp'].map(appearance => {
      const density = appearance === 'soft' ? 'spacious' : 'comfortable'
      return <Surface key={appearance} data-appearance={appearance} data-density={density}>
        <Stack gap="snug">
          <strong>{appearance} · {density}</strong>
          <ChoiceGroup aria-label={'提醒 · ' + appearance} columns={3}
            options={options} value={mode} onValueChange={setMode} />
        </Stack>
      </Surface>
    })}
  </Stack>
}
