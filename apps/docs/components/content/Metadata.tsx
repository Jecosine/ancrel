'use client'

import { ArrowUpRight } from '@ancrel/icons'
import { MetadataStrip } from '@ancrel/workspace'
import type { RegistryItem } from '@/lib/release'
import { release, releaseHref } from '@/lib/paths'

export function Metadata({ item, variant }: {
  item: Pick<RegistryItem, 'id' | 'package' | 'stability' | 'api'>; variant: 'inline' | 'inspector'
}) {
  const { api } = item
  const symbols = 'symbol' in api ? [api.symbol] : 'symbols' in api ? api.symbols : []
  const bindings = symbols.length === 1 || item.id === 'fe.layout' ? '{ ' + symbols.join(', ') + ' }' : '* as api'
  const snippet = 'importPath' in api
    ? 'import ' + bindings + " from '" + api.importPath + "'"
    : 'import ' + api.entrypoint.split(':')[0]
  const source = 'typeRef' in api
    ? 'frontend/' + api.typeRef.split('/')[1] + '/src/' + api.typeRef.split('/').slice(2, -1).join('/')
    : 'backend/python/' + item.id.slice(3)
  const strip = <MetadataStrip variant={variant} importSnippet={snippet}
    items={[
      { id: 'package', label: 'Package', value: item.package.name },
      { id: 'version', label: 'Version', value: item.package.version },
      { id: 'status', label: 'Status', value: item.stability, tone: item.stability === 'stable' ? 'success' : 'warning' },
    ]}
    links={[
      { id: 'source', label: <>Source <ArrowUpRight size={12} /></>, href: 'https://github.com/Jecosine/ancrel/tree/v' + release + '/packages/' + source },
      { id: 'api', label: <>API <ArrowUpRight size={12} /></>, href: releaseHref('typeRef' in api ? api.typeRef : api.contractRef) },
    ]} />
  return item.id === 'fe.layout' ? <div className="ac-docs-layout-meta">{strip}</div> : strip
}
