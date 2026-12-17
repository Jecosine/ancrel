'use client'

import { useState } from 'react'
import { ACCENTS, cssVar } from '@ancrel/tokens'
import { SegmentedControl, Inline, Field, Select, Stack, Surface } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const options = [
  { value: '日', label: '日' },
  { value: '周', label: '周' },
  { value: '归档', label: '归档', disabled: true },
]

export default function App() {
  const [accent, setAccent] = useState('teal')
  const [view, setView] = useState('日')
  return <Stack data-accent={accent}>
    <Field label="强调色"><Select value={accent} onChange={e => setAccent(e.target.value)}
      options={ACCENTS.map(value => ({ value, label: value }))} /></Field>
    {['soft', 'crisp'].map(appearance => {
      const density = appearance === 'soft' ? 'spacious' : 'comfortable'
      return <Surface key={appearance} data-appearance={appearance} data-density={density}>
        <Stack gap="snug">
          <strong>{appearance} · {density}</strong>
          <SegmentedControl fullWidth aria-label={'日程 · ' + appearance} options={options}
            value={view} onValueChange={setView} />
          <Inline><strong style={{ color: cssVar('sys.accent.ink') }}>{view === '日' ? '今天' : '本周'}</strong>
            <span>{view === '日' ? '10:00 · 设计评审' : '3 场会议 · 2 次访谈'}</span>
          </Inline>
        </Stack>
      </Surface>
    })}
  </Stack>
}
