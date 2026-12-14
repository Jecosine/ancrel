import type * as React from 'react'
import type { Density } from '@ancrel/tokens'
import { BottomSheet, Drawer, type DrawerProps } from '@ancrel/ui'
import { WorkspaceShell, ChatComposer, FilterBar, type WorkspaceShellProps, type ChatComposerProps,
  type FilterBarProps } from '@ancrel/workspace'
import { UnifiedDiffBlock, type UnifiedDiffBlockProps } from '@ancrel/workspace/diff'

export const sizes: Record<Density, number> = { compact: 28, comfortable: 32 }
export function control(d: Density) {
  switch (d) {
    case 'compact': return 28
    case 'comfortable': return 32
    default: {
      const unreachable: never = d
      return unreachable
    }
  }
}

export const edges: Record<NonNullable<DrawerProps['side']>, number> = { left: -1, right: 1 }
export const inferred: Record<NonNullable<React.ComponentProps<typeof Drawer>['side']>, number> = edges

type ExactKeys<Component extends React.ElementType, Props> = Exclude<
  keyof React.ComponentProps<Component>, keyof Props | keyof React.RefAttributes<unknown>>
type AssertNever<T extends never> = T
export type Unchanged = AssertNever<
  ExactKeys<typeof WorkspaceShell, WorkspaceShellProps> |
  ExactKeys<typeof ChatComposer, ChatComposerProps> |
  ExactKeys<typeof FilterBar, FilterBarProps> |
  ExactKeys<typeof UnifiedDiffBlock, UnifiedDiffBlockProps>
>

const common = { open: true, title: 'Options', onOpenChange(_open: boolean) {} }
export function probe(side: 'left' | 'right' | 'bottom', ref: React.Ref<HTMLDivElement>) {
  return <>
    <Drawer {...common} side="bottom" ref={ref} />
    <Drawer {...common} side={side} />
    <BottomSheet {...common} onDetentChange={value => value satisfies 'peek' | 'half' | 'full'} />
    <WorkspaceShell narrowLayout="editorial" ref={ref}>
      <ChatComposer label="Draft" value="" onValueChange={String} onSend={String} modelSelector="Model" />
      <FilterBar label="Filter" value="" onValueChange={String} narrowMode="sheet" />
      <UnifiedDiffBlock diff="" narrowMode="files" />
    </WorkspaceShell>
  </>
}

// @ts-expect-error Old props keep their two-edge union.
export const illegal: DrawerProps = { ...common, side: 'bottom' }
// @ts-expect-error No top edge.
export const top = <Drawer {...common} side="top" />
// @ts-expect-error Touch does not extend Density.
export const touch: Density = 'touch'
// @ts-expect-error Only the diff subpath owns this interface.
export type RootDiff = import('@ancrel/workspace').ResponsiveUnifiedDiffBlockProps
