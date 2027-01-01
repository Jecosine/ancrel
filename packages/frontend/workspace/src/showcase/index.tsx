import * as React from 'react'
import { Contrast, Rows3 } from '@ancrel/icons'
import type { Theme, Density } from '@ancrel/tokens'
import { Button, CodeBlock, Divider, Inline, Stack, Surface } from '@ancrel/ui'
import { useControllableState } from '@ancrel/ui/internal'

export type ShowcaseView = 'preview' | 'code'
export type ShowcaseViewport = 'desktop' | 'mobile'

export interface ShowcaseStageProps {
  children: React.ReactNode
  code?: string
  filename?: string
  language?: string
  view?: ShowcaseView
  defaultView?: ShowcaseView
  onViewChange?(view: ShowcaseView): void
  viewport?: ShowcaseViewport
  defaultViewport?: ShowcaseViewport
  onViewportChange?(viewport: ShowcaseViewport): void
  theme?: Theme
  density?: Density
  showThemeControl?: boolean
  showDensityControl?: boolean
  playgroundLink?: React.ReactNode
  toolbarActions?: React.ReactNode
  storageKey?: string
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
}

interface Preferences {
  viewport?: ShowcaseViewport
  theme?: Theme
  density?: Density
}

function usePreferences(key: string | undefined, storage: ShowcaseStageProps['storage']) {
  const [settings, setSettings] = React.useState<Preferences>({})
  React.useEffect(() => {
    const saved: Preferences = {}
    if (key && storage !== null) {
      try {
        const raw = (storage ?? window.localStorage).getItem(key)
        const value = raw && JSON.parse(raw)
        if (value?.theme === 'light' || value?.theme === 'dark') saved.theme = value.theme
        if (value?.density === 'comfortable' || value?.density === 'compact') saved.density = value.density
        if (value?.viewport === 'mobile' || value?.viewport === 'desktop') saved.viewport = value.viewport
      } catch { /* Missing or invalid storage leaves the stage usable. */ }
    }
    setSettings(saved)
  }, [key, storage])
  function change(patch: Preferences) {
    const next = { ...settings, ...patch }
    setSettings(next)
    if (key && storage !== null) {
      try { (storage ?? window.localStorage).setItem(key, JSON.stringify(next)) }
      catch { /* Retain the in-memory selection. */ }
    }
  }
  return [settings, change] as const
}

function Switch<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly T[]
  value: T
  onChange(next: T): void
}) {
  const name = React.useId()
  return <div className="ac-ShowcaseSwitch" data-switch={label} role="radiogroup" aria-label={label}>
    {options.map(option => <label key={option} className="ac-ShowcaseSwitch-option" title={option === 'mobile' ? 'Mobile (390px)' : undefined}>
      <input className="ac-ShowcaseSwitch-input" name={name} aria-label={option[0].toUpperCase() + option.slice(1)} type="radio" value={option}
        checked={value === option} onChange={() => onChange(option)} />
      <span className="ac-ShowcaseSwitch-label">{option[0].toUpperCase() + option.slice(1)}</span>
    </label>)}
  </div>
}

export function ShowcaseStage({
  children, code, filename, language, view, defaultView = 'preview', onViewChange,
  viewport, defaultViewport = 'desktop', onViewportChange, theme, density,
  showThemeControl, showDensityControl, playgroundLink, toolbarActions, storageKey, storage,
}: ShowcaseStageProps) {
  const [current, change] = useControllableState('ShowcaseStage', view, defaultView, onViewChange)
  const [settings, save] = usePreferences(storageKey, storage)
  const [initialViewport] = React.useState(defaultViewport)
  const device = viewport ?? settings.viewport ?? initialViewport
  const localTheme = settings.theme ?? theme
  const localDensity = settings.density ?? density
  const frame = React.useRef<HTMLDivElement>(null)
  return <Surface tone="panel" padding="none" radius="panel" border="hairline" className="ac-ShowcaseStage" data-ac="ShowcaseStage">
    <Inline wrap={false} gap="snug" padding="snug" className="ac-ShowcaseStage-toolbar">
      {code != null && <Switch label="View" options={['preview', 'code']} value={current} onChange={change} />}
      <Switch label="Viewport" options={['desktop', 'mobile']} value={device} onChange={next => {
        if (viewport === undefined) save({ viewport: next })
        onViewportChange?.(next)
      }} />
      {(showThemeControl || showDensityControl) && <div className="ac-ShowcaseSwitch" data-switch="Appearance" role="group" aria-label="Appearance">
      {showThemeControl && <Button aria-label="Theme" title="Theme" className="ac-ShowcaseStage-theme" size="sm" variant="ghost" onClick={() => {
        const inherited = frame.current?.closest('[data-theme]')?.getAttribute('data-theme')
        save({ theme: inherited === 'light' ? 'dark' : 'light' })
      }}><Contrast className="ac-ShowcaseStage-icon" /><span className="ac-ShowcaseStage-text">Theme</span></Button>}
      {showDensityControl && <Button aria-label="Density" title="Density" className="ac-ShowcaseStage-density" size="sm" variant="ghost" onClick={() => {
        const inherited = frame.current?.closest('[data-density]')?.getAttribute('data-density')
        save({ density: inherited === 'compact' ? 'comfortable' : 'compact' })
      }}><Rows3 className="ac-ShowcaseStage-icon" /><span className="ac-ShowcaseStage-text">Density</span></Button>}
      </div>}
      {toolbarActions}
      {playgroundLink != null && <span className="ac-ShowcaseStage-link">{playgroundLink}</span>}
    </Inline>
    <Divider />
    <Stack gap="none" padding="inset" className="ac-ShowcaseStage-canvas" ref={frame} data-theme={localTheme} data-density={localDensity}>
      <div className="ac-ShowcaseStage-frame" data-viewport={device}
        data-density={device === 'mobile' ? 'touch' : undefined}>
        {children}
      </div>
    </Stack>
    {code != null && <Stack gap="none" padding="inset" className="ac-ShowcaseStage-code">
      <CodeBlock code={code} filename={filename} language={language} />
    </Stack>}
  </Surface>
}

export function ShowcaseGallery({ children }: { children: React.ReactNode }) {
  return <div className="ac-ShowcaseGallery" data-ac="ShowcaseGallery">{children}</div>
}

export function ShowcaseMatrix({ children }: { children: React.ReactNode }) {
  return <div className="ac-ShowcaseMatrix" data-ac="ShowcaseMatrix">{children}</div>
}
