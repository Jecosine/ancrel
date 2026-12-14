'use client'

import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { ShowcaseStage } from '@ancrel/workspace/showcase'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

export default function App() {
  const [queued, setQueued] = useState(false)
  return <ShowcaseStage filename="Build.tsx" language="tsx" showThemeControl showDensityControl
    code={'<Button disabled={queued} onClick={() => setQueued(true)}>\n  {queued ? "Queued" : "Run checks"}\n</Button>'}>
    <Button disabled={queued} onClick={() => setQueued(true)}>{queued ? 'Queued' : 'Run checks'}</Button>
    <Button size="sm" variant="ghost" onClick={() => setQueued(false)}>Reset preview</Button>
  </ShowcaseStage>
}
