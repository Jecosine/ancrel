import { DocsLayout } from '@/components/shell/DocsLayout'
import { getReleaseModel, itemName } from '@/lib/release'
import { releaseHref } from '@/lib/paths'

export const metadata = { title: 'Playground' }
export default function Page() {
  return <DocsLayout section="Playground"><article className="ac-docs-prose ac-docs-home">
    <h1>Playground</h1><p>Try the published components, tokens and keyboard helpers. Each playground includes a working sample and its source.</p>
    <ul>{getReleaseModel().items.filter(item => item.layer === 'frontend').map(item => <li key={item.id}><a href={releaseHref('playground/' + item.id + '/')}>{itemName(item)}</a><p>{item.summary}</p></li>)}</ul>
  </article></DocsLayout>
}
