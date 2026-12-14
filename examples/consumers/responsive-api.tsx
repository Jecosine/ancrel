import { createRef, type ComponentProps } from 'react'
import type { Density } from '@ancrel/tokens'
import { BottomSheet, ChipBar, Drawer, type DrawerProps, type ResponsiveDrawerProps } from '@ancrel/ui'
import { ChatComposer, FilterBar, WorkspaceShell, type ChatComposerProps, type FilterBarProps,
  type ShellPane, type WorkspaceShellProps } from '@ancrel/workspace'
import { UnifiedDiffBlock, type UnifiedDiffBlockProps } from '@ancrel/workspace/diff'

// Compile against the actual tarballs and each consumer's React types.
const edges: Record<NonNullable<DrawerProps['side']>, number> = { left: -1, right: 1 }
const sizes: Record<Density, number> = { compact: 28, comfortable: 32 }
export function size(density: Density) {
  switch (density) {
    case 'compact': case 'comfortable': return sizes[density]
    default: { const missing: never = density; return missing }
  }
}

type LegacyKeys<P, Old> = Exclude<keyof P, keyof Old | 'ref' | 'key'> extends never ? true : false
export const legacy: [
  LegacyKeys<ComponentProps<typeof WorkspaceShell>, WorkspaceShellProps>,
  LegacyKeys<ComponentProps<typeof ChatComposer>, ChatComposerProps>,
  LegacyKeys<ComponentProps<typeof FilterBar>, FilterBarProps>,
  LegacyKeys<ComponentProps<typeof UnifiedDiffBlock>, UnifiedDiffBlockProps>,
] = [true, true, true, true]

export function wrap<T extends ComponentProps<typeof Drawer>>(props: T) {
  return <Drawer {...props} title={edges[props.side ?? 'right']} />
}

export function preview(side: ResponsiveDrawerProps['side'], pane: ShellPane) {
  const modal = { title: 'Review', open: true, onOpenChange: (open: boolean) => open }
  return <WorkspaceShell narrowLayout="studio" narrowPane={pane} onNarrowPaneChange={next => next satisfies ShellPane}
    ref={createRef<HTMLDivElement>()} statusBar={<ChatComposer label="Draft" value="" onValueChange={String}
      onSend={String} ref={createRef<HTMLTextAreaElement>()} modelSelector="Model" aboveComposer="Review" />}>
    <Drawer {...modal} side={side} ref={createRef<HTMLDivElement>()} />
    <BottomSheet {...modal} detent="half" onDetentChange={next => next satisfies 'peek' | 'half' | 'full'} />
    <ChipBar aria-label="Checks"><button>Failed</button></ChipBar>
    <FilterBar value="" label="Find" onValueChange={String} narrowMode="sheet" activeChips="Selected" />
    <UnifiedDiffBlock diff="" narrowMode="files" ref={createRef<HTMLPreElement>()} />
  </WorkspaceShell>
}

// @ts-expect-error Only physical left, right and bottom edges are supported.
export const invalidSide = <Drawer open title="Review" onOpenChange={Boolean} side="top" />
// @ts-expect-error The legacy interface keeps its two-edge union.
export const legacyEdge: DrawerProps['side'] = 'bottom'
// @ts-expect-error Density remains independent of touch sizing.
export const invalidDensity: Density = 'touch'
// @ts-expect-error The sheet needs an accessible title.
export const unnamed = <BottomSheet open onOpenChange={Boolean} />
