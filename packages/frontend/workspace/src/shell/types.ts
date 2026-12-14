import type { ReactNode } from 'react'
import type { Theme, Density } from '@ancrel/tokens'
import type { ResizableSplitProps } from '../split/types.js'

export type ShellPane = 'main' | 'sidebar' | 'inspector'

export interface WorkspaceShellProps {
  titleBar?: ReactNode
  rail?: ReactNode
  sidebar?: ReactNode
  children: ReactNode
  inspector?: ReactNode
  statusBar?: ReactNode
  theme?: Theme
  density?: Density
  split?: Pick<
    ResizableSplitProps,
    'leftConfig' | 'rightConfig' | 'minCenterWidth' | 'persistKey' | 'storage' | 'labels' | 'onWidthsChange'
  >
  /** @default 768 */
  narrowBreakpoint?: number
  narrowPane?: ShellPane
  /** @default 'main' */
  defaultNarrowPane?: ShellPane
  onNarrowPaneChange?(pane: ShellPane): void
  mainAs?: 'main' | 'div'
  labels?: Partial<{ showSidebar: string; showInspector: string; backToMain: string }>
  className?: string
}

export type NarrowLayout = 'legacy' | 'workbench' | 'studio' | 'editorial'

export interface ResponsiveWorkspaceShellProps extends WorkspaceShellProps {
  /** @default legacy */
  narrowLayout?: NarrowLayout
  inlineProperties?: ReactNode
  companionBar?: ReactNode
}
