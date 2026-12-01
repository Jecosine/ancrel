'use client'

import { useState } from 'react'
import { Button, StatusBadge } from '@ancrel/ui'
import type { RegistryItem } from '@ancrel/catalog'

export function Stability({ value }: { value: RegistryItem['stability'] }) {
  const statuses = { stable: 'success', experimental: 'warning', deprecated: 'danger' } as const
  return <StatusBadge status={statuses[value]} label={value} />
}
export function CopyImport({ code }: { code: string }) {
  const [message, setMessage] = useState('')
  return <><pre className="ac-docs-import"><code>{code}</code></pre>
    <Button size="sm" onClick={async () => {
      try { await navigator.clipboard.writeText(code); setMessage('Copied') }
      catch { setMessage('Select the import above to copy it.') }
    }}>Copy import</Button> <span role="status">{message}</span></>
}
