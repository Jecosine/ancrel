'use client'

import { useState } from 'react'
import { Button, StatusBadge } from '@ancrel/ui'
import type { RegistryItem } from '@ancrel/catalog'

export function Stability({ value }: { value: RegistryItem['stability'] }) {
  const statuses = { stable: 'success', experimental: 'warning', deprecated: 'danger' } as const
  return <StatusBadge status={statuses[value]} label={value} />
}
export function CopyImport({ code, label = 'Copy import' }: { code: string; label?: string }) {
  const [message, setMessage] = useState('')
  return <><pre className="ac-docs-import"><code>{code}</code></pre>
    <Button size="sm" onClick={async () => {
      try { await navigator.clipboard.writeText(code); setMessage('Copied') }
      catch { setMessage('Select the text above to copy it.') }
    }}>{label}</Button> <span role="status">{message}</span></>
}
