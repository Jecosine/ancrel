import * as React from 'react'
import { Inline } from '@ancrel/ui'

export interface DomainBarItem {
  id: string
  label: React.ReactNode
  href?: string
  icon?: React.ReactNode
  onSelect?(id: string, event: React.MouseEvent<HTMLElement>): void
}

export interface DomainBarLinkProps {
  href: string
  children: React.ReactNode
  className: string
  'aria-current'?: 'page'
  onClick: React.MouseEventHandler<HTMLAnchorElement>
}

export interface DomainBarProps {
  brand?: React.ReactNode
  meta?: React.ReactNode
  items: readonly DomainBarItem[]
  activeId?: string
  renderItemLink?(props: DomainBarLinkProps, item: DomainBarItem): React.ReactNode
  search?: React.ReactNode
  actions?: React.ReactNode
  'aria-label'?: string
}

export const DomainBar = React.forwardRef<HTMLElement, DomainBarProps>(function DomainBar(
  { brand, meta, items, activeId, renderItemLink, search, actions, 'aria-label': label }, ref,
) {
  const links = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    const nav = links.current!
    const active = nav.querySelector<HTMLElement>('[aria-current]')
    if (!active) return
    const bounds = nav.getBoundingClientRect()
    const item = active.getBoundingClientRect()
    if (item.left < bounds.left) nav.scrollLeft += item.left - bounds.left
    else if (item.right > bounds.right) nav.scrollLeft += item.right - bounds.right
  }, [activeId, items])
  return <header className="ac-DomainBar" data-ac="DomainBar" ref={ref}>
    <div className="ac-DomainBar-row">
      <Inline wrap={false} className="ac-DomainBar-start">
        {brand}
        {meta != null && <span className="ac-DomainBar-meta">{meta}</span>}
        <Inline as="nav" wrap={false} ref={links} className="ac-DomainBar-nav" aria-label={label}>
          {items.map(item => {
            const props = {
              className: 'ac-DomainBar-item',
              'aria-current': activeId === item.id ? 'page' as const : undefined,
              onClick: (event: React.MouseEvent<HTMLElement>) => item.onSelect?.(item.id, event),
              children: <>{item.icon != null && <span aria-hidden="true">{item.icon}</span>}{item.label}</>,
            }
            if (item.href == null) return <button key={item.id} type="button" {...props} />
            const link = { ...props, href: item.href }
            return <React.Fragment key={item.id}>{renderItemLink ? renderItemLink(link, item) : <a {...link} />}</React.Fragment>
          })}
        </Inline>
      </Inline>
      <Inline wrap={false} justify="center" className="ac-DomainBar-search">{search}</Inline>
      <Inline wrap={false} justify="end" className="ac-DomainBar-actions">{actions}</Inline>
    </div>
  </header>
})
