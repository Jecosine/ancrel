'use client'

import { useCallback, useEffect, useState } from 'react'

export type StageViewport = 'desktop' | 'mobile'
export type StageTheme = 'dark' | 'light'
export type StageDensity = 'comfortable' | 'compact'

/**
 * Stage preferences are stored under their own namespace so a stage can be pinned to a
 * theme or density without ever overwriting the page preference the Shell owns
 * (`ac-docs:theme` / `ac-docs:density`).
 */
const storageKey = (id: string, name: 'theme' | 'density' | 'viewport') => `ac-docs:stage:${id}:${name}`

function read(id: string, name: 'theme' | 'density' | 'viewport') {
  try {
    return globalThis.localStorage?.getItem(storageKey(id, name)) ?? null
  } catch {
    // A blocked storage only costs the stage its memory between visits.
    return null
  }
}

function write(id: string, name: 'theme' | 'density' | 'viewport', value: string | null) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(storageKey(id, name))
    else globalThis.localStorage?.setItem(storageKey(id, name), value)
  } catch {
    // The mounted stage keeps the setting for this visit.
  }
}

const isTheme = (value: string | null): value is StageTheme => value === 'dark' || value === 'light'
const isDensity = (value: string | null): value is StageDensity => value === 'comfortable' || value === 'compact'

export interface StageSettings {
  viewport: StageViewport
  setViewport(viewport: StageViewport): void
  /** The local override, or undefined while the stage follows the page. */
  theme?: StageTheme
  density?: StageDensity
  /** What the stage actually renders with, page preference included. */
  effectiveTheme: StageTheme
  effectiveDensity: StageDensity
  setTheme(theme: StageTheme | null): void
  setDensity(density: StageDensity | null): void
  toggleTheme(): void
  toggleDensity(): void
}

export function useStageSettings(id: string, defaults: { theme?: StageTheme; density?: StageDensity } = {}): StageSettings {
  const [viewport, setViewportState] = useState<StageViewport>('desktop')
  const [theme, setThemeState] = useState<StageTheme | undefined>(defaults.theme)
  const [density, setDensityState] = useState<StageDensity | undefined>(defaults.density)
  // The first client render has to match the server output, so the page preference is
  // only read after mount. `dark` is the document default the layout renders with.
  const [pageTheme, setPageTheme] = useState<StageTheme>('dark')
  const [pageDensity, setPageDensity] = useState<StageDensity>('comfortable')

  useEffect(() => {
    const root = document.documentElement
    const sync = () => {
      setPageTheme(root.dataset.theme === 'light' ? 'light' : 'dark')
      setPageDensity(root.dataset.density === 'compact' ? 'compact' : 'comfortable')
    }
    sync()
    setViewportState(read(id, 'viewport') === 'mobile' ? 'mobile' : 'desktop')
    const storedTheme = read(id, 'theme')
    if (isTheme(storedTheme)) setThemeState(storedTheme)
    const storedDensity = read(id, 'density')
    if (isDensity(storedDensity)) setDensityState(storedDensity)
    // Follow the page while the stage has no override of its own.
    const observer = typeof MutationObserver === 'undefined' ? undefined
      : new MutationObserver(sync)
    observer?.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-density'] })
    return () => observer?.disconnect()
  }, [id])

  const setTheme = useCallback((next: StageTheme | null) => {
    setThemeState(next ?? undefined)
    write(id, 'theme', next)
  }, [id])

  const setDensity = useCallback((next: StageDensity | null) => {
    setDensityState(next ?? undefined)
    write(id, 'density', next)
  }, [id])

  const effectiveTheme = theme ?? pageTheme
  const effectiveDensity = density ?? pageDensity

  return {
    viewport,
    setViewport(next) {
      setViewportState(next)
      write(id, 'viewport', next)
    },
    theme, density, effectiveTheme, effectiveDensity, setTheme, setDensity,
    // Returning to the page's own value drops the override instead of pinning a
    // duplicate of it, so the stage keeps following the page from then on.
    toggleTheme: () => {
      const next = effectiveTheme === 'light' ? 'dark' : 'light'
      setTheme(next === pageTheme ? null : next)
    },
    toggleDensity: () => {
      const next = effectiveDensity === 'compact' ? 'comfortable' : 'compact'
      setDensity(next === pageDensity ? null : next)
    },
  }
}
