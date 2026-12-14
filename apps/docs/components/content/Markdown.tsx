import type { DocData } from 'fumadocs-mdx'
import type { ReactNode } from 'react'
import { posix } from 'node:path'
import { docHref, releaseHref } from '@/lib/paths'
import { getExample, getInclude, getItem, getRawMarkdown, getReleaseModel, type NavPage } from '@/lib/release'
import { getExpectedBehavior } from '@/lib/source'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './DocsTable'
import { LiveDemo } from './LiveDemo'
import { ComponentGallery, GalleryCell, ShowcaseSection, ShowcaseStage, StateRow } from '../stage'
import { Gallery } from '../galleries'
import { Mark } from '../shell/Mark'

export function Props({ item }: { item: string }) {
  const entry = getItem(item)
  if (entry.kind !== 'react-component') return null
  return <section><h2>Props</h2><div className="ac-docs-table-scroll">
    <Table aria-label={entry.api.symbol + ' props'}>
      <TableHeader><TableRow>{['Prop', 'Type', 'Required', 'Default'].map(name => <TableHead key={name}>{name}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{entry.api.props.map(prop => <TableRow key={prop.name}>
        <TableHead scope="row"><code>{prop.name}</code></TableHead>
        <TableCell mono>{prop.type.replace(/import\("(?:\/|[A-Z]:)[^"]+"\)\.(?=[\w$])/g, '')}</TableCell>
        <TableCell>{prop.required ? 'Yes' : 'No'}</TableCell>
        <TableCell mono>{prop.default ?? '—'}</TableCell>
      </TableRow>)}</TableBody>
    </Table></div></section>
}

function CodeBlock({ children }: { children?: ReactNode }) {
  return <pre tabIndex={0}>{children}</pre>
}

export function Demo({ id }: { id: string }) {
  const item = getItem(id)
  const { entry, code, expectedPath } = getExample(id)
  const Expected = getExpectedBehavior(expectedPath)
  if (item.layer === 'backend') return <section className="ac-docs-example">
    <h2>可运行示例</h2><p><a href={releaseHref(entry)}>{entry}</a></p>
    <pre tabIndex={0}><code>{code}</code></pre>
    <h3>运行命令</h3><pre tabIndex={0}><code>{item.examples[0].command}</code></pre>
    <a href={releaseHref(item.api.contractRef)}>接口数据格式</a>
    <h3>预期结果</h3><Expected components={{ h1: 'h4', h2: 'h4', pre: CodeBlock }} />
  </section>
  return <>
    <ShowcaseStage id={id} title="Live example" titleLevel={2} code={code} codeFilename="App.tsx">
      <LiveDemo id={id} />
    </ShowcaseStage>
    <h3>Expected behavior</h3><Expected components={{ h1: 'h4', h2: 'h4', pre: CodeBlock }} />
  </>
}

function StateMatrix({ item }: { item: string }) {
  // The publisher derives supported states from the component recipe. Reuse its snapshot.
  const page = getReleaseModel().nav.find(p => p.itemId === item)!
  const raw = getRawMarkdown(page)
  const rows = [...raw.matchAll(/^\* ([\w-]+) — (dark\/compact, dark\/comfortable, light\/compact, light\/comfortable)$/gm)]
  if (!rows.length) throw new Error('Missing published state matrix for ' + item)
  return <section><h2>State matrix</h2><div className="ac-docs-table-scroll"><Table aria-label="State matrix">
    <TableHeader><TableRow><TableHead>State</TableHead><TableHead>Theme / density</TableHead></TableRow></TableHeader>
    <TableBody>{rows.map(([, state, contexts]) => <TableRow key={state}><TableHead scope="row">{state}</TableHead><TableCell>{contexts}</TableCell></TableRow>)}</TableBody>
  </Table></div></section>
}

function TokenRef({ path }: { path: string }) {
  const token = getReleaseModel().tokens.find(token => token.path === path)
  if (!token) throw new Error('Unknown token ' + path)
  return <a href={releaseHref('tokens/?token=' + encodeURIComponent(path))}><code>{token.cssVar}</code></a>
}

function linkTo(href: string, source: string) {
  if (/^(?:[a-z]+:|#|\/\/)/i.test(href)) return href
  if (href.startsWith('/')) {
    const path = href.replace(/^\/(?:v\/[^/]+\/)?/, '')
    return /^docs\/(rfcs|plans)\//.test(path) ? undefined : releaseHref(path)
  }
  const [target, suffix = ''] = href.split(/(?=[?#])/, 2)
  const path = posix.join(posix.dirname(source), target)
  if (/^docs\/(rfcs|plans)\//.test(path)) return undefined
  const destination = getReleaseModel().nav.find(page => page.source === path)
  return destination ? docHref(destination.slug) + suffix : releaseHref(path) + suffix
}
export function Markdown({ page, Content, controls }: { page: NavPage; Content: DocData['body']; controls: ReactNode }) {
  return <Content components={{
    Demo, Props, StateMatrix, TokenRef, Gallery,
    ShowcaseStage, ComponentGallery, GalleryCell, ShowcaseSection, StateRow,
    pre: CodeBlock,
    Include: ({ path }: { path: string }) => page.itemId && path === getExample(page.itemId).entry
      ? <Demo id={page.itemId} /> : <pre tabIndex={0}><code>{getInclude(path)}</code></pre>,
    table: ({ children }: { children?: ReactNode }) => <div className="ac-docs-table-scroll"><table>{children}</table></div>,
    li: ({ className, children }: { className?: string; children?: ReactNode }) => <li className={className}>
      {className === 'task-list-item' ? <label>{children}</label> : children}</li>,
    img: ({ src = '', alt = '', title }: { src?: string; alt?: string; title?: string }) => {
      const url = linkTo(src, page.source)
      if (url && src.startsWith('/diagrams/rsi/') && src.endsWith('.svg')) {
        return <a className="ac-docs-diagram" href={url} title={title}>
          {['dark', 'light'].map(theme => <img key={theme} data-diagram-theme={theme}
            src={url.replace(/\.svg$/, '-' + theme + '.svg')} alt={alt} />)}
        </a>
      }
      return <img src={url} alt={alt} title={title} />
    },
    a: ({ href = '', children }: { href?: string; children?: ReactNode }) => {
      const target = linkTo(href, page.source)
      return target ? <a href={target}>{children}</a> : <code>{children}</code>
    },
    h1: ({ children }: { children?: ReactNode }) => page.slug === 'index' ? <header className="ac-docs-hero">
      <div><div className="ac-docs-label">Documentation</div><h1>{children}</h1>{controls}</div><div className="ac-docs-blueprint"><Mark /></div></header>
      : <header><h1>{children}</h1>{controls}</header>,
  }} />
}
