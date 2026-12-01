import { DocumentPage } from '@/components/content/DocumentPage'
export const dynamicParams = false
export function generateStaticParams() { return [{}] }
export default function Home() { return <DocumentPage slug="index" /> }
