import type { ReactNode } from 'react'
import { ShowcaseStage } from '@ancrel/workspace/showcase'

export function GalleryPreview({ id, title, children, defaultDensity }: {
  id: string; title?: ReactNode; children: ReactNode; defaultDensity?: 'compact' | 'comfortable'
}) {
  return <div data-stage={id} className="ac-docs-preview">
    {title && <h3>{title}</h3>}
    <ShowcaseStage density={defaultDensity} storageKey={'ac-docs:stage:' + id} showThemeControl showDensityControl>
      {children}
    </ShowcaseStage>
  </div>
}
