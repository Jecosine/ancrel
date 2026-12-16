import { notFound } from 'next/navigation'
import { getItem, getReleaseModel } from '@/lib/release'
import { releaseHref } from '@/lib/paths'
import { getDocument } from '@/lib/source'
import { getBreadcrumb } from '@/lib/navigation'
import { DocsLayout } from '../shell/DocsLayout'
import { Demo, Markdown, Props } from './Markdown'
import { ReferenceControls } from './ReferenceControls'
import { Inline } from './DocsTable'
import { Metadata } from './Metadata'

export function documentMetadata(slug: string) {
  const page = getReleaseModel().nav.find(page => page.slug === slug)
  if (!page) return {}
  const { title, description } = getDocument(page)
  return { title, description, alternates: { types: { 'text/markdown': releaseHref(page.raw) } } }
}

export function DocumentPage({ slug }: { slug: string }) {
  const page = getReleaseModel().nav.find(page => page.slug === slug)
  if (!page) notFound()
  const item = page.itemId ? getItem(page.itemId) : undefined
  const doc = getDocument(page)
  const metadata = item && { id: item.id, package: item.package, stability: item.stability, api: item.api }
  return <DocsLayout slug={slug} metadata={metadata && <Metadata item={metadata} variant="inspector" />}>
    <article tabIndex={0} lang={doc.language} className={'ac-docs-prose' + (slug === 'index' ? ' ac-docs-home' : '')}>
      {slug !== 'index' && <nav className="ac-docs-breadcrumb" aria-label="Breadcrumb"><Inline as="ol" gap="tight">
        {getBreadcrumb(slug).map((crumb, index, all) => <Inline as="li" gap="tight" wrap={false} key={crumb.name + index}>
          {crumb.href ? <a href={crumb.href}>{crumb.name}</a>
            : <span aria-current={index === all.length - 1 ? 'page' : undefined}>{crumb.name}</span>}
          {index < all.length - 1 && <span className="ac-docs-breadcrumb-sep" aria-hidden="true">/</span>}
        </Inline>)}
      </Inline></nav>}
      {page.status === 'archived' && <p className="ac-docs-archive" role="note">
        Historical archive · This document records a past decision. See the <a href={releaseHref()}>current guides</a> for supported APIs.
      </p>}
      <Markdown metadata={metadata && <Metadata item={metadata} variant="inline" />} page={page} Content={doc.body} controls={<ReferenceControls slug={slug} raw={page.raw}
        item={item && { id: item.id, package: item.package }} />} />
      {item?.layer === 'backend' && !doc.includes.includes(item.examples[0].entry) && <Demo id={item.id} />}
      {item?.layer === 'backend' && <section><h2>接口数据格式</h2>
        <p>发送请求或处理返回值时，可以按 <a href={releaseHref(item.api.contractRef)}>{item.api.contractRef}</a> 核对字段。</p></section>}
      {item && <>{item.layer === 'frontend' && item.kind !== 'react-component' && <section><h2>Exports</h2><ul>{item.api.symbols.map(symbol => <li key={symbol}><code>{symbol}</code></li>)}</ul></section>}
        {Object.entries({ Constraints: item.constraints, 'Anti-patterns': item.antiPatterns }).map(([label, values]) =>
          values.length > 0 && <section key={label}><h2>{doc.language === 'zh-Hans' || item.layer === 'backend' ? (label === 'Constraints' ? '使用条件' : '常见错误') : label}</h2><ul>{values.map(value => <li key={value}>{value}</li>)}</ul></section>)}</>}
      {slug.startsWith('start/') && slug !== 'start/prompt-studio' && (
        <details className="ac-docs-disclosure">
          <summary className="ac-docs-disclosure-summary">
            <svg className="ac-docs-disclosure-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
              strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="M6.25 4.25L10 8L6.25 11.75" />
            </svg>
            <span>WorkspaceShell API reference</span>
          </summary>
          <div className="ac-docs-disclosure-body"><Props item="fe.workspace-shell" /></div>
        </details>
      )}
      <Inline as="footer" gap="section" className="ac-docs-resources">
        <a href={releaseHref(page.raw)}>Raw Markdown ↗</a>
        <a href={releaseHref(item ? 'registry/' + item.id + '.json' : 'registry.json')}>Registry JSON ↗</a>
      </Inline>
    </article>
  </DocsLayout>
}
