'use client'

import type { ReactNode } from 'react'
import { useStage } from './StageContext'

export type StageCanvasKind = 'plain' | 'dotted' | 'grid' | 'sunken'
export type StageLayout = 'centered' | 'wide' | 'flush'
export type StageAlign = 'center' | 'start'
export type StageMinHeight = 'sm' | 'md' | 'lg'

/**
 * The canvas is the only element that carries `data-theme` / `data-density`, so a stage
 * can be pinned locally while the page keeps its own preference. It also keeps the
 * `ac-docs-demo` class the published end-to-end assertions look for.
 */
export function StageCanvas({ children, canvas, layout, align, minHeight }: {
  children: ReactNode
  canvas: StageCanvasKind
  layout: StageLayout
  align?: StageAlign
  minHeight: StageMinHeight
}) {
  const { theme, density, mobile } = useStage()
  return (
    <div className="ac-Stage-canvas ac-docs-demo" data-canvas={canvas} data-layout={layout}
      onFocus={event => {
        // Tabbing back from the right separator can leave half the diff offscreen.
        const target = event.target
        if (!target.matches('.ac-SplitExample-diff, .ac-BatchD-log')) return
        const split = target.closest('.ac-SplitExample, .ac-BatchD-split')
        if (split && split.scrollWidth > split.clientWidth) {
          target.scrollIntoView({ block: 'nearest', inline: 'center' })
        }
      }}
      data-ac-touch={mobile ? 'auto' : undefined} data-align={align} data-min-height={minHeight} data-theme={theme} data-density={density}>
      {children}
    </div>
  )
}
