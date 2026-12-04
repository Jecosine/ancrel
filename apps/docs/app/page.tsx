import { DocumentPage, documentMetadata } from '@/components/content/DocumentPage'
export function generateMetadata() { return documentMetadata('index') }
export const dynamicParams = false
export function generateStaticParams() { return [{}] }
export default function Home() { return <DocumentPage slug="index" /> }
