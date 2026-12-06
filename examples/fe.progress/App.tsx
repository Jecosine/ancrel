'use client'

import { useState } from 'react'
import { Button, Progress } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const PAGES = 4

// A review queue: the amount of work is known, the amount finished is not yet known.
export default function App() {
  const [pages, setPages] = useState<number>()
  const finished = pages === PAGES
  return <>
    <Progress label="Pages reviewed" value={pages} max={PAGES} />
    <Button variant="primary" disabled={finished} onClick={() => setPages((pages ?? 0) + 1)}>
      Review one page
    </Button>
    <Button variant="ghost" disabled={pages === undefined} onClick={() => setPages(undefined)}>
      Start over
    </Button>
  </>
}
