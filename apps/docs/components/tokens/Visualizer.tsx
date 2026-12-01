'use client'

import { useEffect, useState } from 'react'
import { Select, StatusBadge } from '@ancrel/ui'
import type { ContrastPair, TokenContext } from '@/lib/release'
import { releaseHref } from '@/lib/paths'
import type { TokenRow } from './token-data'

export function Visualizer({ rows, pairs, contexts }: { rows: TokenRow[]; pairs: ContrastPair[]; contexts: TokenContext[] }) {
  const [family, setFamily] = useState('ink')
  const [path, setPath] = useState('sys.ink.primary')
  const [context, setContext] = useState<TokenContext>('dark/comfortable')
  useEffect(() => {
    function sync() {
      const requested = new URLSearchParams(location.search).get('token')
      const row = rows.find(entry => entry.path === requested) ?? rows.find(entry => entry.path === 'sys.ink.primary')!
      setFamily(row.family)
      setPath(row.path)
    }
    sync()
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [rows])
  function selectToken(value: string) {
    const url = new URL(location.href)
    url.searchParams.set('token', value)
    history.replaceState(history.state, '', url)
    setPath(value)
  }
  const families = [...new Set(rows.map(row => row.family))].sort()
  const visible = rows.filter(row => !family || row.family === family)
  const token = rows.find(row => row.path === path)!
  const checks = pairs.filter(pair => pair.context === context && (pair.fg === path || pair.bg === path))
  return <><div className="ac-token-controls"><label>Role family<Select value={family} onChange={e => {
    const next = e.target.value
    setFamily(next)
    if (next && token.family !== next) selectToken(rows.find(row => row.family === next)!.path)
  }} options={['', ...families].map(value => ({ value, label: value || 'All families' }))} /></label>
    <label>Token<Select value={path} onChange={e => selectToken(e.target.value)}
      options={visible.map(row => ({ value: row.path, label: row.path }))} /></label></div>
    <section><h2><code>{path}</code></h2>
      <dl className="ac-token-meta"><dt>CSS variable</dt><dd><code>{token.cssVar}</code></dd>
        <dt>Tailwind v3 / v4</dt><dd><code>{token.utility}</code></dd></dl>
      <div className="ac-docs-table-scroll"><table aria-label="Resolved token values"><thead><tr>
        <th scope="col">Context</th><th scope="col">Resolved CSS</th><th scope="col">Alias chain</th></tr></thead>
        <tbody>{contexts.map(key => <tr key={key}><th scope="row">{key}</th><td>
          {token.type === 'color' && <span className="ac-token-swatch" data-theme={key.split('/')[0]} aria-hidden="true"
            style={{ backgroundColor: 'var(' + token.cssVar + ')' }} />}<code>{token.values[key]}</code></td>
          <td><code>{[path, ...token.chains[key]].join(' → ')}</code></td></tr>)}</tbody></table></div>
      <h3>Consumer items</h3>{token.consumers.length ? <ul className="ac-token-consumers">{token.consumers.map(id =>
        <li key={id}><a href={releaseHref('docs/frontend/' + id.slice(3) + '/')}>{id}</a></li>)}</ul> : <p>No component declares this token.</p>}</section>
    <section><h2>WCAG 2.2 contrast</h2><label>Contrast context <Select value={context} onChange={e => setContext(e.target.value as TokenContext)}
      options={contexts.map(value => ({ value, label: value }))} /></label>
      {checks.length ? <ul className="ac-token-pairs">{checks.map(pair => <li key={[pair.fg, pair.bg, pair.kind].join('/')}>
        <code>{pair.fg} on {pair.bg}</code><small>{pair.kind} · requires {pair.required}:1</small>
        <StatusBadge status={pair.pass ? 'success' : 'danger'} label={(pair.pass ? 'Pass ' : 'Fail ') + pair.ratio + ':1'} /></li>)}</ul>
        : <p>The release has no contrast pair for this token in this context.</p>}</section></>
}
