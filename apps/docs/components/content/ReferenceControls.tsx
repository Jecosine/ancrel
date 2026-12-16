'use client'

import { useEffect, useMemo, useState } from 'react'
import { Inline, SplitButton, StatusBadge } from '@ancrel/ui'
import { docHref, release, releaseHref } from '@/lib/paths'
import type { RegistryItem } from '@ancrel/catalog'

export function Stability({ value }: { value: RegistryItem['stability'] }) {
  const statuses = { stable: 'success', experimental: 'warning', deprecated: 'danger' } as const
  return <StatusBadge status={statuses[value]} label={value} />
}

// Scope the request to one page. A failed warm-up must not poison later clicks.
function markdownReader(href: string) {
  let cached: string | Promise<string> | undefined
  return () => {
    cached ??= fetch(href, { mode: 'same-origin', redirect: 'error' }).then(response => {
      if (!response.ok) throw new Error('Cannot read release file')
      return response.text()
    }).then(text => {
      cached = text
      return text
    }).catch(error => {
      cached = undefined
      throw error
    })
    return cached
  }
}

export function ReferenceControls({ slug, raw, item }: {
  slug: string; raw: string; item?: Pick<RegistryItem, 'id' | 'package'>
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'copied' | 'error' | 'select'>('idle')
  const [fallback, setFallback] = useState('')
  const href = releaseHref(raw)
  const read = useMemo(() => markdownReader(href), [href])
  useEffect(() => {
    void Promise.resolve(read()).catch(() => { /* Retry on demand. */ })
  }, [read])

  async function copy(withContext: boolean) {
    setState('loading')
    const absolute = (path: string) => new URL(path, window.location.origin).href
    const header = [
      'Ancrel release: ' + release,
      'Page: ' + absolute(docHref(slug)),
      ...(item ? ['Item: ' + item.id, 'Package: ' + item.package.name + '@' + item.package.version] : []),
      'Registry: ' + absolute(releaseHref(item ? 'registry/' + item.id + '.json' : 'registry.json')),
    ].join('\n')
    const format = (text: string) => withContext ? header + '\n\n' + text : text
    const markdown = read()
    try {
      // WebKit requires starting the write within the click, even when the
      // bytes for a ClipboardItem are still in flight.
      if (typeof markdown === 'string') {
        await navigator.clipboard.writeText(format(markdown))
      } else if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        const blob = markdown.then(text => new Blob([format(text)], { type: 'text/plain' }))
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
      } else {
        await navigator.clipboard.writeText(format(await markdown))
      }
      setState('copied')
    } catch {
      try {
        setFallback(format(await markdown))
        setState('select')
      } catch {
        setState('error')
      }
    }
  }
  return <Inline className="ac-docs-copy">
    <SplitButton size="sm" busy={state === 'loading'} onClick={() => copy(true)} menuLabel="Copy options"
      items={[
        { id: 'markdown', label: 'Copy Markdown', onSelect: () => void copy(false) },
        { id: 'raw', label: 'Open raw .md', onSelect: () => window.location.assign(href) },
      ]}>Copy for AI</SplitButton>
    <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'select' ? 'Select and copy the text below.' : ''}</span>
    {state === 'select' && <textarea aria-label="Markdown to copy" readOnly value={fallback}
      rows={5} onFocus={event => event.target.select()} />}
    {state === 'error' && <span role="alert">Could not load Markdown. <a href={href}>Open raw Markdown</a></span>}
  </Inline>
}
