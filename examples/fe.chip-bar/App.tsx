'use client'

import { useState } from 'react'
import { Button, ChipBar } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const checks = ['Tests', 'Types', 'Lint', 'Bundle', 'Docs', 'Preview']

export default function App() {
  const [selected, setSelected] = useState<string[]>([])
  return <>
    <ChipBar aria-label="Build checks">
      {checks.map(name => <Button key={name} aria-pressed={selected.includes(name)}
        onClick={() => setSelected(current => current.includes(name)
          ? current.filter(item => item !== name) : [...current, name])}>{name}</Button>)}
      <Button variant="ghost" disabled={!selected.length} onClick={() => setSelected([])}>Clear</Button>
    </ChipBar>
    <output>{selected.length ? selected.join(', ') : 'All checks'}</output>
  </>
}
