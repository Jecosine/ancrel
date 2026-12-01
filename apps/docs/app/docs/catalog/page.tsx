import { CatalogFilters, CatalogProvider, CatalogTable } from '@/components/catalog/Catalog'
import { DocsLayout } from '@/components/shell/DocsLayout'
import { getItem, getRegistry, itemName } from '@/lib/release'

export const metadata = { title: 'Catalog' }
export const dynamicParams = false
export function generateStaticParams() { return [{}] }
export default function Page() {
  const rows = getRegistry().items.map(entry => {
    const item = getItem(entry.id)
    const symbols = item.layer !== 'frontend' ? '' : item.kind === 'react-component' ? item.api.symbol : item.api.symbols.join(' ')
    return { ...entry, owner: item.owner, name: itemName(item), symbols, slug: item.docs.slice(4, -3) }
  })
  return <CatalogProvider rows={rows}><DocsLayout section="Catalog" sidebar={<CatalogFilters />}>
    <article className="ac-docs-prose ac-docs-catalog"><div className="ac-docs-breadcrumb">Documentation <span>/</span> Registry</div>
      <h1>Catalog</h1><CatalogTable /></article>
  </DocsLayout></CatalogProvider>
}
