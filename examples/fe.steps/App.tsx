'use client'

import { useState } from 'react'
import { Button, CodeBlock, Step, Steps } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [split, setSplit] = useState(true)
  return <>
    <Button aria-pressed={split} onClick={() => setSplit(!split)}>Side-by-side commands</Button>
    <Steps layout={split ? 'split' : 'stack'}>
      <Step title="Install dependencies" aside={<CodeBlock code="pnpm install --frozen-lockfile" />}>
        Use the versions pinned by the repository.
      </Step>
      <Step title="Start the server" aside={<CodeBlock code="pnpm dev" />}>
        Open the local address printed in your terminal.
      </Step>
    </Steps>
  </>
}
