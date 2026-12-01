import { DocumentPage, documentTitle } from '@/components/content/DocumentPage'
import { getReleaseModel } from '@/lib/release'
export const dynamicParams = false
export function generateStaticParams() {
  return getReleaseModel().nav.filter(page => page.itemId && page.slug.startsWith('frontend/')).map(page => ({ slug: page.slug.slice(9) }))
}
type PageProps = { params: Promise<{ slug: string }> }
export async function generateMetadata({ params }: PageProps) { return { title: documentTitle('frontend/' + (await params).slug) } }
export default async function Page({ params }: PageProps) { return <DocumentPage slug={'frontend/' + (await params).slug} /> }
