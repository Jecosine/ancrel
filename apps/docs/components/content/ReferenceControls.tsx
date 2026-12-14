'use client'

import { useState } from 'react'
import { SplitButton, StatusBadge } from '@ancrel/ui'
import { docHref, release, releaseHref } from '@/lib/paths'
import type { RegistryItem } from '@ancrel/catalog'

export function Stability({ value }: { value: RegistryItem['stability'] }) {
  const statuses = { stable: 'success', experimental: 'warning', deprecated: 'danger' } as const
  return <StatusBadge status={statuses[value]} label={value} />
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
    <SplitButton size="sm" busy={state === 'loading'} onClick={() => copy(true)} menuLabel="Copy options"
      items={[
        { id: 'markdown', label: 'Copy Markdown', onSelect: () => void copy(false) },
        { id: 'raw', label: 'Open raw .md', onSelect: () => window.location.assign(href) },
      ]}>Copy for AI</SplitButton>
    <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'select' ? 'Select and copy the text below.' : ''}</span>
    {state === 'select' && <textarea aria-label="Markdown to copy" readOnly value={fallback}
      rows={5} onFocus={event => event.target.select()} />}
    {state === 'error' && <span role="alert">Could not load Markdown. <a href={href}>Open raw Markdown</a></span>}
  </div>
}
