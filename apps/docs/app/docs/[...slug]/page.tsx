import { DocumentPage, documentTitle } from '@/components/content/DocumentPage'
import { getReleaseModel } from '@/lib/release'
export const dynamicParams = false
export function generateStaticParams() {
  return getReleaseModel().nav.filter(page => !page.itemId && page.slug !== 'index').map(page => ({ slug: page.slug.split('/') }))
}
type PageProps = { params: Promise<{ slug: string[] }> }
export async function generateMetadata({ params }: PageProps) { return { title: documentTitle((await params).slug.join('/')) } }
export default async function Page({ params }: PageProps) { return <DocumentPage slug={(await params).slug.join('/')} /> }
