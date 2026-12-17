import * as React from 'react'
import type { Density } from '@ancrel/tokens'
import { BottomSheet, Drawer, type DrawerProps } from '@ancrel/ui'
import { WorkspaceShell, ChatComposer, FilterBar, type WorkspaceShellProps, type ChatComposerProps,
  type FilterBarProps } from '@ancrel/workspace'
import { UnifiedDiffBlock, type UnifiedDiffBlockProps } from '@ancrel/workspace/diff'

export const sizes: Record<Density, number> = { compact: 28, comfortable: 32, spacious: 38 }
export function control(d: Density) {
  switch (d) {
    case 'compact': return 28
    case 'comfortable': return 32
    case 'spacious': return 38
    default: {
      const unreachable: never = d
      return unreachable
    }
  }
}

export const edges: Record<NonNullable<DrawerProps['side']>, number> = { left: -1, right: 1, bottom: 0 }
export const inferred: Record<NonNullable<React.ComponentProps<typeof Drawer>['side']>, number> = edges

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
type Assert<T extends true> = T
type Surface<C extends React.ElementType, P, R> = Equal<React.ComponentProps<C>, P & React.RefAttributes<R>>
export type Contracts = [
  Assert<Surface<typeof Drawer, DrawerProps, HTMLDivElement>>,
  Assert<Surface<typeof WorkspaceShell, WorkspaceShellProps, HTMLDivElement>>,
  Assert<Surface<typeof ChatComposer, ChatComposerProps, HTMLTextAreaElement>>,
  Assert<Surface<typeof FilterBar, FilterBarProps, HTMLDivElement>>,
  Assert<Surface<typeof UnifiedDiffBlock, UnifiedDiffBlockProps, HTMLPreElement>>,
  Assert<Surface<typeof import('@ancrel/workspace').UnifiedDiffBlock, UnifiedDiffBlockProps, HTMLPreElement>>,
]

function wrap<P extends object>(Component: React.ComponentType<P>) {
  return (props: P) => <Component {...props} />
}
const WrappedShell = wrap(WorkspaceShell)
const WrappedComposer = wrap(ChatComposer)
const WrappedFilters = wrap(FilterBar)
const WrappedDiff = wrap(UnifiedDiffBlock)
const WrappedDrawer = wrap(Drawer)
const common = { open: true, title: 'Options', onOpenChange(_open: boolean) {} }
export function probe(side: 'left' | 'right' | 'bottom', ref: React.Ref<HTMLDivElement>) {
  return <>
    <WrappedDrawer {...common} side={side} closeLabel="Dismiss" ref={ref} />
    <BottomSheet {...common} onDetentChange={value => value satisfies 'peek' | 'half' | 'full'} />
    <WrappedShell preset="editorial" ref={ref} domainBar="Domain" outline="Contents" companionBar="Footer">
      <WrappedComposer label="Draft" value="" onValueChange={String} onSend={String} modelSelector="Model" aboveComposer="Info" />
      <WrappedFilters label="Filter" value="" onValueChange={String} narrowMode="sheet" activeChips="Active" />
      <WrappedDiff diff="" narrowMode="files" plain={false} files={[]} />
    </WrappedShell>
  </>
}

// @ts-expect-error No top edge.
export const top = <Drawer {...common} side="top" />
// @ts-expect-error The old pane swap has been removed.
export const invalidLayout = <WorkspaceShell preset="legacy">Draft</WorkspaceShell>
// @ts-expect-error A textarea ref cannot target a pre.
export const wrongRef = <UnifiedDiffBlock diff="" ref={React.createRef<HTMLTextAreaElement>()} />
// @ts-expect-error Touch does not extend Density.
export const touch: Density = 'touch'
