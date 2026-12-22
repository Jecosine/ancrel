import type { ReactNode } from 'react'

/** `horizontal` places panes side by side; `vertical` stacks them top to bottom. */
export type SplitOrientation = 'horizontal' | 'vertical'

export type SplitPaneKey = 'first' | 'second'

export interface SplitPane {
  id: string
  /** Title shown in the pane header and used to label the pane region. */
  title: ReactNode
  meta?: ReactNode
  icon?: ReactNode
  /** Actions rendered on the trailing edge of the header, sibling to the collapse button. */
  actions?: ReactNode
  /** Allow collapsing through the header button. @default true */
  collapsible?: boolean
  defaultCollapsed?: boolean
  /** Preferred size in CSS pixels along the split axis. */
  defaultSize?: number
  minSize?: number
  maxSize?: number
  children: ReactNode
}

export interface SplitSizes {
  first: number
  second: number
}

export interface SplitCollapsed {
  first?: boolean
  second?: boolean
}

export interface CollapsibleSplitHeaderRenderProps {
  pane: SplitPane
  collapsed: boolean
  toggle(): void
  controlsId: string
  titleId: string
}

export interface CollapsibleSplitProps {
  /** Accessible name for the split group. */
  label?: string
  /** @default 'horizontal' */
  orientation?: SplitOrientation
  panes: readonly [SplitPane, SplitPane]
  /** Controlled sizes in CSS pixels. Omit for uncontrolled sizing. */
  sizes?: SplitSizes
  defaultSizes?: SplitSizes
  /** Controlled collapse state. Omit for uncontrolled collapse. */
  collapsed?: SplitCollapsed
  defaultCollapsed?: SplitCollapsed
  onSizeChange?(sizes: SplitSizes): void
  onCollapsedChange?(id: SplitPaneKey, collapsed: boolean): void
  /** Fires when the separator reset gesture restores the default size. */
  onReset?(): void
  /** Replace the built-in pane header. Attach `titleId` to the title element. */
  renderHeader?(props: CollapsibleSplitHeaderRenderProps): ReactNode
  /**
   * Auto policy for small containers. `'none'` keeps the configured panes.
   * `'container'` stacks the panes in document order when the measured container
   * cannot fit both minimum sizes.
   * @default 'none'
   */
  collapseMode?: 'none' | 'container'
  /** Accessible name announced for the draggable separator. @default 'Resize panes' */
  separatorLabel?: string
  className?: string
}
