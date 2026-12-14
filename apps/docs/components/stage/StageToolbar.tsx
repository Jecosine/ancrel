'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Button, IconButton } from '@ancrel/ui'
import { Icon } from '../shell/Icons'
import { useStage } from './StageContext'

export interface StagePlaygroundLink { href: string; label?: ReactNode }

/**
 * Every control in the toolbar is reachable by keyboard and keeps its own name. The
 * names deliberately avoid the page-level preferences ("Light theme", "Compact
 * density") so a stage never collides with the Shell's own toggles.
 */
export function StageToolbar({ title, titleLevel, code, view, playground }: {
  title?: ReactNode
  titleLevel?: 2 | 3 | 4
  code?: string
  view: 'preview' | 'code'
  playground: StagePlaygroundLink | null
}) {
  const { id, viewport, setViewport, effectiveTheme, effectiveDensity, toggleTheme, toggleDensity } = useStage()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    if (code === undefined) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // Without clipboard access the code panel stays the way to read the source.
      setCopied(false)
    }
  }

  const viewName = 'ac-stage-view-' + id
  // A page that needs the stage in its heading outline passes a level; otherwise the
  // title is only a label and the page keeps owning its headings.
  const Title = titleLevel === 2 ? 'h2' : titleLevel === 3 ? 'h3' : titleLevel === 4 ? 'h4' : 'div'
  const themeLabel = effectiveTheme === 'light' ? 'Stage theme: dark' : 'Stage theme: light'
  const densityLabel = effectiveDensity === 'compact' ? 'Stage density: comfortable' : 'Stage density: compact'
  return (
    <div className="ac-Stage-toolbar">
      {code !== undefined && <div className="ac-ButtonGroup ac-Stage-view" role="group" aria-label="Stage view">
        <label className="ac-Button" data-variant="ghost" data-size="sm">
          <input type="radio" name={viewName} value="preview" defaultChecked={view === 'preview'} />
          Preview
        </label>
        <label className="ac-Button" data-variant="ghost" data-size="sm">
          <input type="radio" name={viewName} value="code" defaultChecked={view === 'code'} />
          Code
        </label>
      </div>}
      {title != null && <Title className="ac-Stage-title">{title}</Title>}
      <div className="ac-ButtonGroup ac-Stage-view ac-Stage-size" role="group" aria-label="Stage viewport">
        {(['desktop', 'mobile'] as const).map(size =>
          <label key={size} className="ac-Button" data-variant="ghost" data-size="sm">
            <input type="radio" name={'ac-stage-viewport-' + id} value={size}
              checked={viewport === size} onChange={() => setViewport(size)} />
            {size === 'desktop' ? 'Desktop' : 'Mobile (390px)'}
          </label>)}
      </div>
      <div className="ac-Stage-actions" role="group" aria-label="Stage controls">
        <IconButton size="sm" icon={<Icon name="Theme" />} aria-label={themeLabel} title={themeLabel}
          pressed={effectiveTheme === 'light'} onClick={toggleTheme} />
        <IconButton size="sm" icon={<Icon name="Density" />} aria-label={densityLabel} title={densityLabel}
          pressed={effectiveDensity === 'compact'} onClick={toggleDensity} />
        {code !== undefined && <Button size="sm" variant="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy source'}</Button>}
        <span className="ac-Stage-live" aria-live="polite">{copied ? 'Source copied to the clipboard.' : ''}</span>
        {playground && <a className="ac-Stage-link" href={playground.href}>{playground.label ?? 'Open playground ↗'}</a>}
      </div>
    </div>
  )
}
