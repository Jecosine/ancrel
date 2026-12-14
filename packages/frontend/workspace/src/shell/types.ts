import type { ReactNode, Ref } from 'react'
import type { Theme, Density } from '@ancrel/tokens'
import type { ResizableSplitProps } from '../split/types.js'

export type ShellPane = 'main' | 'sidebar' | 'inspector'

export type ShellLayout = 'workbench' | 'studio' | 'editorial'

export interface WorkspaceShellProps {
  /** @default workbench */
  preset?: ShellLayout
  domainBar?: ReactNode
  outline?: ReactNode
  /** @default 1160 */
  outlineBreakpoint?: number
  inlineProperties?: ReactNode
  companionBar?: ReactNode
  mainRef?: Ref<HTMLElement>
  inspectorCollapsed?: boolean
  defaultInspectorCollapsed?: boolean
  onInspectorCollapsedChange?(collapsed: boolean): void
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
  labels?: Partial<{ showSidebar: string; showInspector: string; backToMain: string; hideInspector: string }>
  className?: string
}
