'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { StageSettings } from './useStageSettings'

export interface StageContextValue extends StageSettings {
  id: string
}

const StageContext = createContext<StageContextValue | null>(null)

export function StageProvider({ id, settings, children }: {
  id: string; settings: StageSettings; children: ReactNode
}) {
  return <StageContext.Provider value={{ id, ...settings }}>{children}</StageContext.Provider>
}

export function useStage(): StageContextValue {
  const value = useContext(StageContext)
  if (!value) throw new Error('useStage must be used inside <ShowcaseStage>')
  return value
}
