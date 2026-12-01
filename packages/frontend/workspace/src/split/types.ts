import type { ReactNode } from 'react'

export interface SideConfig {
  defaultWidth: number
  minWidth: number
  maxWidth: number
}

export interface SplitWidths {
  left?: number
  right?: number
}

export interface SplitStorage {
  read(key: string): string | null
  write(key: string, value: string): void
}

export interface ResizableSplitLabels {
  leftHandle: string
  rightHandle: string
}

export interface ResizableSplitProps {
  left?: ReactNode
  children: ReactNode
  right?: ReactNode
  leftConfig?: SideConfig
  rightConfig?: SideConfig
  minCenterWidth?: number
  persistKey?: string
  storage?: SplitStorage | null
  onWidthsChange?(widths: SplitWidths): void
  labels?: Partial<ResizableSplitLabels>
  className?: string
}

export interface ResizeHandleProps {
  side: 'left' | 'right'
  value: number
  min: number
  max: number
  label: string
  controls?: string
  onResize(next: number): void
  onCommit(next: number): void
  onReset(): void
}
