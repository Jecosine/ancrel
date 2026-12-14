'use client'

import type { ReactNode } from 'react'
import { releaseHref } from '@/lib/paths'
import { StageProvider } from './StageContext'
import { StageToolbar, type StagePlaygroundLink } from './StageToolbar'
import { StageCanvas, type StageAlign, type StageCanvasKind, type StageLayout, type StageMinHeight } from './StageCanvas'
import { StageCode } from './StageCode'
import { useStageSettings, type StageDensity, type StageTheme } from './useStageSettings'

export interface ShowcaseStageProps {
  /** Catalog id, e.g. `fe.button`. Drives the playground link and the stored preferences. */
  id: string
  /** Toolbar title. A string also becomes the region's accessible name. */
  title?: ReactNode
  /** Render the title as a heading of this level, so a page keeps its heading outline. */
  titleLevel?: 2 | 3 | 4
  /** Preview content. */
  children: ReactNode
  /** Source shown in the code panel. Omit it for a preview-only stage. */
  code?: string
  codeLanguage?: string
  codeFilename?: string
  /** Which panel the CSS-only view toggle starts on. */
  defaultView?: 'preview' | 'code'
  /** Pin the stage to a theme or density. Omit to follow the page until the reader changes it. */
  defaultTheme?: StageTheme
  defaultDensity?: StageDensity
  canvas?: StageCanvasKind
  /** `centered` for specimens, `wide` for full-width content, `flush` for edge-to-edge surfaces. */
  layout?: StageLayout
  align?: StageAlign
  minHeight?: StageMinHeight
  /** `false` renders no toolbar; the preview and the code are then both visible. */
  toolbar?: boolean
  /** `false` hides the playground link, or pass an explicit destination and label. */
  playground?: false | StagePlaygroundLink
  className?: string
}

/**
 * The shared showcase stage: a hairline-framed canvas with an optional toolbar and a
 * code panel. It keeps the two class names the published assertions depend on —
 * `.ac-docs-example` on the frame and `.ac-docs-demo` on the canvas — and renders the
 * code `<pre>` as a direct child of the frame.
 *
 * Without JavaScript the frame is still complete: the view toggle is a radio group
 * driven by CSS, the canvas renders in the page theme, and the playground link works.
 */
export function ShowcaseStage({
  id, title, titleLevel, children, code, codeLanguage = 'tsx', codeFilename = 'App.tsx',
  defaultView = 'preview', defaultTheme, defaultDensity, canvas = 'dotted', layout = 'centered',
  align, minHeight = 'md', toolbar = true, playground, className,
}: ShowcaseStageProps) {
  const settings = useStageSettings(id, { theme: defaultTheme, density: defaultDensity })
  const link = playground === false ? null
    : playground ?? { href: releaseHref('playground/' + id + '/'), label: 'Open playground ↗' }
  const label = typeof title === 'string' ? title + ' stage' : 'Stage ' + id
  return (
    <StageProvider id={id} settings={settings}>
      <section className={['ac-docs-example', 'ac-Stage', className].filter(Boolean).join(' ')}
        role="region" aria-label={label} data-ac="Stage" data-stage={id} data-viewport={settings.viewport}
        data-view={toolbar && code !== undefined ? 'toggle' : 'both'}>
        {toolbar && <StageToolbar title={title} titleLevel={titleLevel} code={code} view={defaultView} playground={link} />}
        <div className="ac-Stage-viewport" tabIndex={settings.viewport === 'mobile' ? 0 : undefined}>
          <StageCanvas canvas={canvas} layout={layout} align={align} minHeight={minHeight}>{children}</StageCanvas>
        </div>
        {code !== undefined && <StageCode code={code} language={codeLanguage} filename={codeFilename} />}
      </section>
    </StageProvider>
  )
}

export { ShowcaseStage as Stage }
export type { ShowcaseStageProps as StageProps }
