'use client'

import { useState } from 'react'
import { Button, CodeBlock } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [verbose, setVerbose] = useState(false)
  const code = 'pnpm test' + (verbose ? ' --reporter=verbose' : '')
  return <CodeBlock filename="Run checks" language="sh" code={code} copyLabel="Copy command"
    actions={<Button size="sm" aria-pressed={verbose} onClick={() => setVerbose(!verbose)}>Verbose</Button>} />
}
