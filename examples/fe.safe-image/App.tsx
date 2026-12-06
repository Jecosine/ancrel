'use client'

import { useState } from 'react'
import { Button, SafeImage } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const mountain = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 48'%3E%3Cpath d='M0 48L32 8l16 22 10-12 22 30z'/%3E%3C/svg%3E"
const missing = 'https://example.invalid/mountain.png'

// A thumbnail that may not resolve. Changing the source retries, without remounting the view.
export default function App() {
  const [source, setSource] = useState(mountain)
  return <>
    <SafeImage src={source} alt="Mountain silhouette" width={80} height={48} />
    <Button onClick={() => setSource(source === mountain ? missing : mountain)}>
      {source === mountain ? 'Point at a missing source' : 'Restore the original source'}
    </Button>
  </>
}
