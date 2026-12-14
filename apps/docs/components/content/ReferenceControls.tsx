'use client'

import { useState } from 'react'
import { Button, StatusBadge } from '@ancrel/ui'
import { docHref, release, releaseHref } from '@/lib/paths'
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

export function ReferenceControls({ slug, raw, item }: {
  slug: string; raw: string; item?: Pick<RegistryItem, 'id' | 'package'>
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'copied' | 'error' | 'select'>('idle')
  const [fallback, setFallback] = useState('')
  const href = releaseHref(raw)
  async function copy(withContext: boolean) {
    setState('loading')
    let markdown: string
    try {
      const response = await fetch(href, { mode: 'same-origin', redirect: 'error' })
      if (!response.ok) throw new Error('Cannot read release file')
      markdown = await response.text()
    } catch {
      setState('error')
      return
    }
    const absolute = (path: string) => new URL(path, window.location.origin).href
    const header = [
      'Ancrel release: ' + release,
      'Page: ' + absolute(docHref(slug)),
      ...(item ? ['Item: ' + item.id, 'Package: ' + item.package.name + '@' + item.package.version] : []),
      'Registry: ' + absolute(releaseHref(item ? 'registry/' + item.id + '.json' : 'registry.json')),
    ].join('\n')
    const text = withContext ? header + '\n\n' + markdown : markdown
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setFallback(text)
      setState('select')
    }
  }
  return <div className="ac-docs-copy">
    <Button size="sm" disabled={state === 'loading'} onClick={() => copy(false)}>Copy Markdown</Button>
    <Button size="sm" disabled={state === 'loading'} onClick={() => copy(true)}>Copy for AI</Button>
    <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'select' ? 'Select and copy the text below.' : ''}</span>
    {state === 'select' && <textarea aria-label="Markdown to copy" readOnly value={fallback}
      rows={5} onFocus={event => event.target.select()} />}
    {state === 'error' && <span role="alert">Could not load Markdown. <a href={href}>Open raw Markdown</a></span>}
  </div>
}
