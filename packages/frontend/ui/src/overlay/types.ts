import type { ReactNode, RefObject } from 'react'

export interface PortalProps {
  children: ReactNode
  container?: HTMLElement | null
  /** Inherit the theme and density at this element when mounting outside its subtree. */
  scopeRef?: RefObject<HTMLElement | null>
}

export interface FocusScopeProps {
  children: ReactNode
  trapped?: boolean
  restoreFocus?: boolean
  initialFocusRef?: RefObject<HTMLElement | null>
}

export interface DismissOptions {
  open: boolean
  layerRef: RefObject<HTMLElement | null>
  triggerRef?: RefObject<HTMLElement | null>
  onDismiss(reason: 'escape' | 'outside'): void
  disabled?: boolean
}

export interface LayerStackProps {
  children: ReactNode
}
