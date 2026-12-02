import { DocsLayout } from '@/components/shell/DocsLayout'
import { getReleaseModel, itemName } from '@/lib/release'
import { docHref, releaseHref } from '@/lib/paths'

export const metadata = { title: 'Playground' }
export default function Page() {
  const { items } = getReleaseModel()
  return <DocsLayout section="Playground"><article className="ac-docs-prose ac-docs-home">
    <h1>Playground</h1><p>Try the published components, tokens and keyboard helpers. Each playground includes a working sample and its source.</p>
    <ul>{items.filter(item => item.layer === 'frontend').map(item => <li key={item.id}><a href={releaseHref('playground/' + item.id + '/')}>{itemName(item)}</a><p>{item.summary}</p></li>)}</ul>
    <section>
      <h2>后端契约与 CLI 示例 / Backend Contracts &amp; CLI Examples</h2>
      <ul>{items.filter(item => item.layer === 'backend').map(item => <li key={item.id}>
        <a href={docHref(item.docs.slice(4, -3))}>{itemName(item)}</a><p>{item.summary}</p>
      </li>)}</ul>
    </section>
  </article></DocsLayout>
}
