'use client'

import { useState } from 'react'
import { ACCENTS } from '@ancrel/tokens'
import { Slider, Field, Select, Stack, Surface } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [accent, setAccent] = useState('teal')
  const [rate, setRate] = useState(1)
  return <Stack data-accent={accent}>
    <Field label="强调色"><Select value={accent} onChange={e => setAccent(e.target.value)}
      options={ACCENTS.map(value => ({ value, label: value }))} /></Field>
    {['soft', 'crisp'].map(appearance => {
      const density = appearance === 'soft' ? 'spacious' : 'comfortable'
      return <Surface key={appearance} data-appearance={appearance} data-density={density}>
        <Stack gap="snug">
          <strong>{appearance} · {density}</strong>
          <Slider label="语速" showValue min={0.5} max={1.5} step={0.05}
            value={rate} onValueChange={setRate} formatValue={n => n.toFixed(2) + '×'} />
          <Slider disabled label="音量" showValue defaultValue={60} formatValue={n => n + '%'} />
        </Stack>
      </Surface>
    })}
  </Stack>
}
