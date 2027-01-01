import type { DocData } from 'fumadocs-mdx'
import { ArrowUpRight } from '@ancrel/icons'
import { Children, isValidElement, type ReactNode } from 'react'
import { posix } from 'node:path'
import { docHref, releaseHref } from '@/lib/paths'
import { getExample, getInclude, getItem, getReleaseModel, type NavPage } from '@/lib/release'
import { getExpectedBehavior } from '@/lib/source'
import { CodeBlock, Inline, Step, Steps, ShowcaseStage, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './DocsTable'
import { LiveDemo } from './LiveDemo'
import { RecipeStage } from '../recipes/RecipeStage'
import { Gallery } from '../galleries'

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

function Fence({ code, language }: { code: string; language?: string }) {
  return <div className="ac-docs-fence"><CodeBlock code={code} language={language} tone="contrast" /></div>
}

function GuideStep({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [prose, cards] = Children.toArray(children).filter(isValidElement<{ children: ReactNode }>)
  return <Step title={title} headingLevel={2} titleId={id} aside={cards?.props.children}>
    {prose.props.children}
  </Step>
}

export function Demo({ id }: { id: string }) {
  const item = getItem(id)
  const { entry, code, expectedPath } = getExample(id)
  const Expected = getExpectedBehavior(expectedPath)
  if (item.layer === 'backend') return <section className="ac-docs-example">
    <h2>可运行示例</h2><p><a href={releaseHref(entry)}>{entry}</a></p>
    <Fence code={code} language="python" />
    <h3>运行命令</h3><Fence code={item.examples[0].command} language="sh" />
    <a href={releaseHref(item.api.contractRef)}>接口数据格式</a>
    <h3>预期结果</h3><Expected components={{ h1: 'h4', h2: 'h4', Fence }} />
  </section>
  return <>
    <section className="ac-docs-example" data-stage={id}>
      <h2 id="live-example">Live example</h2>
      <ShowcaseStage code={code} filename="App.tsx" language="tsx" storageKey={'ac-docs:stage:' + id}
        showThemeControl showDensityControl={!['fe.segmented-control', 'fe.choice-group', 'fe.slider'].includes(id)}
        playgroundLink={<a className="ac-docs-play-link" aria-label="Open playground" href={releaseHref('playground/' + id + '/')}><span>Playground</span> <ArrowUpRight size={12} /></a>}>
        <LiveDemo id={id} />
      </ShowcaseStage>
    </section>
    <h3>预期行为</h3><Expected components={{ h1: 'h4', h2: 'h4', Fence }} />
  </>
}

function StateMatrix({ item }: { item: string }) {
  const { contexts, states } = getReleaseModel()
  const rows = states[item]
  return <section><h2>State matrix</h2><div className="ac-docs-table-scroll"><Table aria-label="State matrix">
    <TableHeader><TableRow><TableHead>State</TableHead><TableHead>Theme / density</TableHead></TableRow></TableHeader>
    <TableBody>{rows.map(state => <TableRow key={state}><TableHead scope="row">{state}</TableHead><TableCell>{contexts.join(', ')}</TableCell></TableRow>)}</TableBody>
  </Table></div></section>
}

function TokenRef({ path }: { path: string }) {
  const token = getReleaseModel().tokens.find(token => token.path === path)
  if (!token) throw new Error('Unknown token ' + path)
  return <a href={releaseHref('tokens/?token=' + encodeURIComponent(path))}><code>{token.cssVar}</code></a>
}

function TokenValues({ paths }: { paths: string }) {
  const { contexts, tokens } = getReleaseModel()
  const selected = paths.split(' ').map(path => tokens.find(token => token.path === path)!)
  return <section><h2>Token values</h2><div className="ac-docs-table-scroll">
    <Table aria-label="Token values">
      <TableHeader><TableRow><TableHead>Context</TableHead>
        {selected.map(token => <TableHead key={token.path}><TokenRef path={token.path} /></TableHead>)}
      </TableRow></TableHeader>
      <TableBody>{contexts.map(context => <TableRow key={context}>
        <TableHead scope="row">{context}</TableHead>
        {selected.map(token => <TableCell key={token.path} mono>{token.values[context]}</TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
  </div></section>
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
export function Markdown({ page, Content, controls, metadata }: { metadata?: ReactNode; page: NavPage; Content: DocData['body']; controls: ReactNode }) {
  return <Content components={{
    Demo, Props, StateMatrix, TokenRef, TokenValues, Gallery,
    GuideStep, Guide: ({ children }: { children: ReactNode }) => <Steps layout="split">{children}</Steps>,
    Prose: 'div', Cards: 'div',
    ArticleMetadata: () => metadata ? <div className="ac-docs-meta">{metadata}</div> : null,
    Fence,
    Include: ({ path }: { path: string }) => page.itemId && path === getExample(page.itemId).entry
      ? <Demo id={page.itemId} />
      : path.startsWith('apps/docs/components/recipes/') ? <RecipeStage filename={posix.basename(path)} source={getInclude(path)} />
      : <CodeBlock code={getInclude(path)} filename={path} tone="contrast" />,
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
    h1: ({ children }: { children?: ReactNode }) => <Inline as="header" justify="between" className="ac-docs-heading">
      <h1>{children}</h1>{controls}
    </Inline>,
  }} />
}
