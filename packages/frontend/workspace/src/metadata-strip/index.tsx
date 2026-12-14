import type { ReactNode } from 'react'
import { Badge, CopyButton, type Tone } from '@ancrel/ui'

export interface MetadataItem {
  id: string
  label: ReactNode
  value: ReactNode
  href?: string
  tone?: Tone
}

export interface MetadataLink {
  id: string
  label: ReactNode
  href: string
}

export interface MetadataStripProps {
  items: readonly MetadataItem[]
  variant?: 'inline' | 'inspector'
  importSnippet?: string
  links?: readonly MetadataLink[]
}

export function MetadataStrip({ items, variant = 'inline', importSnippet, links }: MetadataStripProps) {
  return <div className="ac-MetadataStrip" data-ac="MetadataStrip" data-variant={variant}>
    <dl className="ac-MetadataStrip-list">
      {items.map(item => {
        const value = item.tone ? <Badge tone={item.tone}>{item.value}</Badge> : item.value
        return <div key={item.id} className="ac-MetadataStrip-item">
          <dt className="ac-MetadataStrip-label">{item.label}</dt>
          <dd className="ac-MetadataStrip-value">{item.href
            ? <a className="ac-MetadataStrip-link" href={item.href}>{value}</a> : value}</dd>
        </div>
      })}
    </dl>
    {importSnippet != null && <div className="ac-MetadataStrip-snippet">
      <code tabIndex={0} className="ac-MetadataStrip-import"
        onClick={event => event.currentTarget.focus()}>{importSnippet}</code>
      <CopyButton text={importSnippet} />
    </div>}
    {links?.map(link => <a key={link.id} className="ac-MetadataStrip-link" href={link.href}>{link.label}</a>)}
  </div>
}
