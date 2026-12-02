import { DocumentPage, documentMetadata } from '@/components/content/DocumentPage'
import { getReleaseModel } from '@/lib/release'
export const dynamicParams = false
export function generateStaticParams() {
  return getReleaseModel().nav.filter(page => page.itemId && page.slug.startsWith('backend/')).map(page => ({ slug: page.slug.slice(8) }))
}
type PageProps = { params: Promise<{ slug: string }> }
export async function generateMetadata({ params }: PageProps) { return documentMetadata('backend/' + (await params).slug) }
export default async function Page({ params }: PageProps) { return <DocumentPage slug={'backend/' + (await params).slug} /> }
