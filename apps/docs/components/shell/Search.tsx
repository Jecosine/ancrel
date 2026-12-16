'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Inline, Stack, Button, TextInput } from '@ancrel/ui'
import { releaseHref } from '@/lib/paths'
import { Icon } from './Icons'

type Result = { title: string; url: string }
type Lookup = (query: string) => Result[]
let lookup: Promise<Lookup> | undefined
function getLookup() {
  lookup ??= import('@/lib/search.mjs').then(({ openSearchIndex }) => openSearchIndex(releaseHref('search-index.json')))
    .catch(error => { lookup = undefined; throw error })
  return lookup
}

export function Search() {
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [active, setActive] = useState(0)
  const [notice, setNotice] = useState('')
  const [shortcut, setShortcut] = useState('')

  const openSearch = useCallback(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    input.current?.focus()
    setOpen(true)
  }, [])

  useEffect(() => {
    setShortcut(/Mac|iPad|iPhone/.test(navigator.platform) ? '⌘ K' : 'Ctrl K')
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openSearch()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [openSearch])
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setResults([])
    setActive(0)
    setNotice(query.trim() ? 'Searching…' : '')
    getLookup().then(find => {
      if (cancelled) return
      const matches = query.trim() ? find(query) : []
      setResults(matches)
      setNotice(query.trim() && !matches.length ? 'No matching pages' : '')
    }).catch(() => { if (!cancelled) setNotice('Search index unavailable') })
    return () => { cancelled = true }
  }, [open, query])

  return <>
    <Button size="sm" ref={trigger} disabled={!shortcut} variant="secondary" aria-haspopup="dialog" onClick={openSearch}
      aria-label="Search documentation" className="ac-docs-search-trigger" leadingIcon={<Icon name="Search" />}>
      <span className="ac-docs-search-caption">Search</span><kbd>{shortcut || 'Ctrl K'}</kbd>
    </Button>
    <dialog ref={dialog} className="ac-docs-search" aria-labelledby="ac-search-title"
      onClose={event => {
        // A keyboard shortcut can reopen the dialog before its queued close event runs.
        if (event.currentTarget.open) return
        setOpen(false); setQuery(''); trigger.current?.focus()
      }}>
      <Inline justify="between" wrap={false} className="ac-docs-search-head"><h2 id="ac-search-title">Search documentation</h2>
        <Button size="sm" variant="ghost" onClick={() => dialog.current?.close()}>Close</Button></Inline>
      <TextInput ref={input} aria-label="Search pages" placeholder="Component, guide, or keyword…"
        role="combobox" aria-autocomplete="list" aria-controls="ac-search-results" aria-expanded={!!results.length}
        aria-activedescendant={results[active] ? 'ac-search-result-' + active : undefined}
        value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          if (event.nativeEvent.isComposing || !results.length) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
            setActive(next)
            document.getElementById('ac-search-result-' + next)?.scrollIntoView({ block: 'nearest' })
          } else if (event.key === 'Enter') {
            event.preventDefault()
            window.location.assign(results[active].url)
          }
        }} />
      <p role="status">{notice}</p>
      <Stack as="ul" gap="hair" role="listbox" aria-label="Matching pages" id="ac-search-results">
        {results.map((result, index) => <li key={result.url} role="option" id={'ac-search-result-' + index}
          aria-selected={index === active} onMouseEnter={() => setActive(index)} onClick={() => window.location.assign(result.url)}>
          <strong>{result.title}</strong><small>{result.url.split('/').slice(3).join('/') || 'Overview'}</small>
        </li>)}
      </Stack>
    </dialog>
  </>
}
