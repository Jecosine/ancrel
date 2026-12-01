import { notFound } from 'next/navigation'
import { getItem, getReleaseModel } from '@/lib/release'
import { getDocument } from '@/lib/source'
import { DocsLayout } from '../shell/DocsLayout'
import { Markdown, Props } from './Markdown'
import { Inspector } from './Inspector'

export function documentMetadata(slug: string) {
  const page = getReleaseModel().nav.find(page => page.slug === slug)
  if (!page) return {}
  const { title, description } = getDocument(page)
  return { title, description }
}

export function DocumentPage({ slug }: { slug: string }) {
  const page = getReleaseModel().nav.find(page => page.slug === slug)
  if (!page) notFound()
  const item = page.itemId ? getItem(page.itemId) : undefined
  const doc = getDocument(page)
  return <DocsLayout slug={slug} inspector={<Inspector page={page} />}>
    <article tabIndex={0} lang={doc.language} className={'ac-docs-prose' + (slug === 'index' ? ' ac-docs-home' : '')}>
      {slug !== 'index' && <div className="ac-docs-breadcrumb">Documentation <span>/</span> {slug.split('/')[0]}</div>}
      <Markdown page={page} Content={doc.body} />
      {item && <>{item.layer === 'frontend' && item.kind !== 'react-component' && <section><h2>Exports</h2><ul>{item.api.symbols.map(symbol => <li key={symbol}><code>{symbol}</code></li>)}</ul></section>}
        {Object.entries({ Constraints: item.constraints, 'Anti-patterns': item.antiPatterns }).map(([label, values]) =>
          values.length > 0 && <section key={label}><h2>{label}</h2><ul>{values.map(value => <li key={value}>{value}</li>)}</ul></section>)}</>}
      {slug.startsWith('start/') && <details><summary>WorkspaceShell API reference</summary><Props item="fe.workspace-shell" /></details>}
    </article>
  </DocsLayout>
}
