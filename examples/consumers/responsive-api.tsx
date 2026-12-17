import { createRef, type ComponentProps, type ComponentType } from 'react'
import type { Density } from '@ancrel/tokens'
import { BottomSheet, ChipBar, Drawer, type DrawerProps } from '@ancrel/ui'
import { ChatComposer, FilterBar, WorkspaceShell, type ChatComposerProps, type FilterBarProps,
  type ShellPane, type WorkspaceShellProps } from '@ancrel/workspace'
import { UnifiedDiffBlock, type UnifiedDiffBlockProps } from '@ancrel/workspace/diff'

// Compile against the actual tarballs and each consumer's React types.
const edges: Record<NonNullable<DrawerProps['side']>, number> = { left: -1, right: 1, bottom: 0 }
const sizes: Record<Density, number> = { compact: 28, comfortable: 32, spacious: 38 }
export function size(density: Density) {
  switch (density) {
    case 'compact': case 'comfortable': case 'spacious': return sizes[density]
    default: { const missing: never = density; return missing }
  }
}

type Keys<P> = Exclude<keyof P, 'key' | 'ref'>
type SameKeys<A, B> = [Exclude<Keys<A>, Keys<B>> | Exclude<Keys<B>, Keys<A>>] extends [never] ? true : false
type Assert<T extends true> = T
export type Contracts = [
  Assert<SameKeys<ComponentProps<typeof Drawer>, DrawerProps>>,
  Assert<SameKeys<ComponentProps<typeof WorkspaceShell>, WorkspaceShellProps>>,
  Assert<SameKeys<ComponentProps<typeof ChatComposer>, ChatComposerProps>>,
  Assert<SameKeys<ComponentProps<typeof FilterBar>, FilterBarProps>>,
  Assert<SameKeys<ComponentProps<typeof UnifiedDiffBlock>, UnifiedDiffBlockProps>>,
  Assert<SameKeys<ComponentProps<typeof import('@ancrel/workspace').UnifiedDiffBlock>, UnifiedDiffBlockProps>>,
]

function wrap<P extends object>(Component: ComponentType<P>) {
  return (props: P) => <Component {...props} />
}
const Shell = wrap(WorkspaceShell)
const Composer = wrap(ChatComposer)
const Filters = wrap(FilterBar)
const Diff = wrap(UnifiedDiffBlock)
const Panel = wrap(Drawer)

export function preview(side: DrawerProps['side'], pane: ShellPane) {
  const modal = { title: 'Review', open: true, onOpenChange: (open: boolean) => open }
  return <Shell preset="studio" domainBar="Builds" outline="Details" narrowPane={pane} onNarrowPaneChange={next => next satisfies ShellPane}
    ref={createRef<HTMLDivElement>()} statusBar={<Composer label="Draft" value="" onValueChange={String}
      onSend={String} ref={createRef<HTMLTextAreaElement>()} modelSelector="Model" aboveComposer="Review" />}>
    <Panel {...modal} side={side} closeLabel="Close review" title={edges[side ?? 'right']} ref={createRef<HTMLDivElement>()} />
    <BottomSheet {...modal} detent="half" onDetentChange={next => next satisfies 'peek' | 'half' | 'full'} />
    <ChipBar aria-label="Checks"><button>Failed</button></ChipBar>
    <Filters value="" label="Find" onValueChange={String} narrowMode="sheet" activeChips="Selected" />
    <Diff diff="" files={[]} narrowMode="files" ref={createRef<HTMLPreElement>()} />
  </Shell>
}

// @ts-expect-error Only physical left, right and bottom edges are supported.
export const invalidSide = <Drawer open title="Review" onOpenChange={Boolean} side="top" />
// @ts-expect-error The pane-swapping layout has been removed.
export const invalidPreset = <WorkspaceShell preset="legacy">Review</WorkspaceShell>
// @ts-expect-error A patch ref points at a pre element.
export const invalidDiffRef = <Diff diff="" ref={createRef<HTMLTextAreaElement>()} />
// @ts-expect-error A draft ref points at a textarea.
export const invalidComposerRef = <Composer label="Draft" value="" onValueChange={String} onSend={String} ref={createRef<HTMLDivElement>()} />
// @ts-expect-error The shell forwards a div ref.
export const invalidShellRef = <Shell ref={createRef<SVGSVGElement>()}>Review</Shell>
// @ts-expect-error Density remains independent of touch sizing.
export const invalidDensity: Density = 'touch'
// @ts-expect-error The sheet needs an accessible title.
export const unnamed = <BottomSheet open onOpenChange={Boolean} />
