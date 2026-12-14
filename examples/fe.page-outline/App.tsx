'use client'

import { useState } from 'react'
import { PageOutline } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

const items = [
  { id: 'atlas-setup', title: 'Configure the runner' },
  { id: 'atlas-cache', title: 'Cache dependencies', level: 3 },
  { id: 'atlas-checks', title: 'Verify the build' },
] as const

export default function App() {
  const [current, setCurrent] = useState<string>(items[0].id)
  return <>
    <PageOutline title="Runner guide" items={items} activeId={current} onSelectItem={(item, event) => {
      event.preventDefault()
      setCurrent(item.id)
      document.getElementById(item.id)?.focus()
    }} />
    <article>
      <h2 id="atlas-setup" tabIndex={-1}>Configure the runner</h2>
      <p>Choose an image with the same Node version as your workstation.</p>
      <h3 id="atlas-cache" tabIndex={-1}>Cache dependencies</h3>
      <p>Include the lockfile hash in the cache key.</p>
      <h2 id="atlas-checks" tabIndex={-1}>Verify the build</h2>
      <p>Run the test suite before publishing the artifact.</p>
    </article>
  </>
}
