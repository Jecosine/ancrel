import { notFound } from 'next/navigation'
import { DocsLayout } from '@/components/shell/DocsLayout'
import { LiveSource, PlaygroundProvider, Preview } from '@/components/playground/Playground'
import { getExample, getInclude, getItem, getReleaseModel, itemName } from '@/lib/release'
import { docHref, releaseHref } from '@/lib/paths'
import '../playground.css'

export const dynamicParams = false
export function generateStaticParams() { return getReleaseModel().items.filter(item => item.layer === 'frontend').map(({ id }) => ({ id })) }
type Props = { params: Promise<{ id: string }> }
export async function generateMetadata({ params }: Props) { return { title: (await params).id + ' playground' } }

export default async function Page({ params }: Props) {
  const { id } = await params
  const page = getReleaseModel().nav.find(entry => entry.itemId === id)
  if (!page) notFound()
  const item = getItem(id)
  const example = getExample(id)
  const editable = page.editableProps ?? []
  const source = getInclude('apps/docs/components/playground/samples/' + id.slice(3) + '.tsx')
  return <PlaygroundProvider id={id} editable={editable}><DocsLayout section="Playground" inspector={<LiveSource source={source} />}>
    <article className="ac-docs-prose ac-play-page"><div className="ac-docs-breadcrumb"><a href={releaseHref('playground/')}>Playground</a> / {id}</div>
      <h1>{itemName(item)} playground</h1><p>{item.summary}</p><Preview hasEditable={editable.length > 0} />
      <section><h2>Published example</h2><a href={docHref(page.slug)}>API reference</a>
        <pre tabIndex={0} aria-label="Published source"><code>{example.code}</code></pre></section>
    </article>
  </DocsLayout></PlaygroundProvider>
}
