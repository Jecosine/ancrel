import * as React from 'react'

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
  return <header className="ac-DomainBar" data-ac="DomainBar" ref={ref}>
    <div className="ac-DomainBar-row">
      <div className="ac-DomainBar-start">
        {brand}
        {meta != null && <span className="ac-DomainBar-meta">{meta}</span>}
        <nav className="ac-DomainBar-nav" aria-label={label}>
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
        </nav>
      </div>
      <div className="ac-DomainBar-search">{search}</div>
      <div className="ac-DomainBar-actions">{actions}</div>
    </div>
  </header>
})
