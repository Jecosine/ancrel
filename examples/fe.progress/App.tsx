'use client'

import { useState } from 'react'
import { Button, Progress } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [pages, setPages] = useState<number>()
  return <>
    <Progress label="Pages reviewed" value={pages} max={4} />
    <Button disabled={pages === 4} onClick={() => setPages((pages ?? 0) + 1)}>Review one page</Button>
  </>
}
