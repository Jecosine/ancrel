import * as React from 'react'
import { Badge } from '../badge/index.js'
import type { ErrorCardProps } from './types.js'

export const ErrorCard = React.forwardRef<HTMLDivElement, ErrorCardProps>(function ErrorCard(
  { title, code, detail, actions, tone = 'danger', className }, ref,
) {
  const titleId = React.useId()
  // A failure interrupts; a notice informs. Only danger and warning are announced
  // assertively, and every tone keeps the tone it was given.
  const assertive = tone === 'danger' || tone === 'warning'
  return <div ref={ref} role={assertive ? 'alert' : 'status'} aria-labelledby={titleId}
    data-ac="ErrorCard" data-tone={tone}
    className={className ? `ac-ErrorCard ${className}` : 'ac-ErrorCard'}>
    <div className="ac-ErrorCardHeader">
      <div className="ac-ErrorCardTitle" id={titleId}>{title}</div>
      {code && <Badge className="ac-ErrorCardCode" tone={tone} variant="outline">{code}</Badge>}
    </div>
    {detail != null && <div className="ac-ErrorCardDetail">{detail}</div>}
    {actions != null && <div className="ac-ErrorCardActions">{actions}</div>}
  </div>
})
