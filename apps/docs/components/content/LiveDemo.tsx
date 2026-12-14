'use client'

import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

// Explicit chunks let each page load only the fixture it demonstrates.
const demos: Record<string, ComponentType> = {
  'fe.code-block': dynamic(() => import('../../../../examples/fe.code-block/App')),
  'fe.split-button': dynamic(() => import('../../../../examples/fe.split-button/App')),
  'fe.steps': dynamic(() => import('../../../../examples/fe.steps/App')),
  'fe.domain-bar': dynamic(() => import('../../../../examples/fe.domain-bar/App')),
  'fe.page-outline': dynamic(() => import('../../../../examples/fe.page-outline/App')),
  'fe.metadata-strip': dynamic(() => import('../../../../examples/fe.metadata-strip/App')),
  'fe.showcase-stage': dynamic(() => import('../../../../examples/fe.showcase-stage/App')),
  'fe.activity-rail': dynamic(() => import('../../../../examples/fe.activity-rail/App')),
  'fe.badge': dynamic(() => import('../../../../examples/fe.badge/App')),
  'fe.button': dynamic(() => import('../../../../examples/fe.button/App')),
  'fe.chat-composer': dynamic(() => import('../../../../examples/fe.chat-composer/App')),
  'fe.checkbox': dynamic(() => import('../../../../examples/fe.checkbox/App')),
  'fe.client-core': dynamic(() => import('./ClientCoreDemo')),
  'fe.data-table': dynamic(() => import('../../../../examples/fe.data-table/App')),
  'fe.dialog': dynamic(() => import('../../../../examples/fe.dialog/App')),
  'fe.disclosure': dynamic(() => import('../../../../examples/fe.disclosure/App')),
  'fe.bottom-sheet': dynamic(() => import('../../../../examples/fe.bottom-sheet/App')),
  'fe.chip-bar': dynamic(() => import('../../../../examples/fe.chip-bar/App')),
  'fe.drawer': dynamic(() => import('../../../../examples/fe.drawer/App')),
  'fe.error-card': dynamic(() => import('../../../../examples/fe.error-card/App')),
  'fe.event-list': dynamic(() => import('../../../../examples/fe.event-list/App')),
  'fe.field': dynamic(() => import('../../../../examples/fe.field/App')),
  'fe.filter-bar': dynamic(() => import('../../../../examples/fe.filter-bar/App')),
  'fe.icon-button': dynamic(() => import('../../../../examples/fe.icon-button/App')),
  'fe.ime': dynamic(() => import('../../../../examples/fe.ime/App')),
  'fe.math': dynamic(() => import('../../../../examples/fe.math/App')),
  'fe.nav-tree': dynamic(() => import('../../../../examples/fe.nav-tree/App')),
  'fe.overlay': dynamic(() => import('../../../../examples/fe.overlay/App')),
  'fe.popover': dynamic(() => import('../../../../examples/fe.popover/App')),
  'fe.progress': dynamic(() => import('../../../../examples/fe.progress/App')),
  'fe.resizable-split': dynamic(() => import('../../../../examples/fe.resizable-split/App')),
  'fe.safe-image': dynamic(() => import('../../../../examples/fe.safe-image/App')),
  'fe.select': dynamic(() => import('../../../../examples/fe.select/App')),
  'fe.simple-markdown': dynamic(() => import('../../../../examples/fe.simple-markdown/App')),
  'fe.status-badge': dynamic(() => import('../../../../examples/fe.status-badge/App')),
  'fe.table': dynamic(() => import('../../../../examples/fe.table/App')),
  'fe.tabs': dynamic(() => import('../../../../examples/fe.tabs/App')),
  'fe.toast': dynamic(() => import('../../../../examples/fe.toast/App')),
  'fe.tokens': dynamic(() => import('../../../../examples/fe.tokens/App')),
  'fe.tooltip': dynamic(() => import('../../../../examples/fe.tooltip/App')),
  'fe.transcript': dynamic(() => import('../../../../examples/fe.transcript/App')),
  'fe.unified-diff-block': dynamic(() => import('../../../../examples/fe.unified-diff-block/App')),
  'fe.workspace-shell': dynamic(async () => {
    const { default: Workspace } = await import('../../../../examples/fe.workspace-shell/App')
    return function EmbeddedWorkspace() { return <Workspace embedded /> }
  }),
}

/**
 * The specimen only. Its frame, ground and local theme come from the `ShowcaseStage`
 * the page renders around it, so an example never styles its own container.
 */
export function LiveDemo({ id }: { id: string }) {
  const Example = demos[id]
  if (!Example) throw new Error('Missing live demo for ' + id)
  return <Example />
}
