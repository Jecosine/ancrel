'use client'

import dynamic from 'next/dynamic'
import { useEffect, type ComponentType } from 'react'

// The shell can hydrate before the specimen's chunk has loaded.
function live(id: string, load: () => Promise<{ default: ComponentType }>) {
  return dynamic(async () => {
    const { default: Specimen } = await load()
    return function HydratedSpecimen() {
      useEffect(() => {
        const stage = document.querySelector('[data-stage="' + id + '"]')
        stage?.setAttribute('data-demo-ready', '')
        return () => stage?.removeAttribute('data-demo-ready')
      }, [])
      return <Specimen />
    }
  })
}

// Explicit chunks let each page load only the fixture it demonstrates.
const demos: Record<string, ComponentType> = {
  'fe.work-dispatch-tree': live('fe.work-dispatch-tree', () => import('../../../../examples/fe.work-dispatch-tree/App')),
  'fe.collapsible-split': live('fe.collapsible-split', () => import('../../../../examples/fe.collapsible-split/App')),
  'fe.scope-policy-matrix': live('fe.scope-policy-matrix', () => import('../../../../examples/fe.scope-policy-matrix/App')),
  'fe.model-role-matrix': live('fe.model-role-matrix', () => import('../../../../examples/fe.model-role-matrix/App')),
  'fe.provider-manager': live('fe.provider-manager', () => import('../../../../examples/fe.provider-manager/App')),
  'fe.provider-config-form': live('fe.provider-config-form', () => import('../../../../examples/fe.provider-config-form/App')),
  'fe.provider-connection-tester': live('fe.provider-connection-tester', () => import('../../../../examples/fe.provider-connection-tester/App')),
  'fe.model-picker': live('fe.model-picker', () => import('../../../../examples/fe.model-picker/App')),
  'fe.code-block': live('fe.code-block', () => import('../../../../examples/fe.code-block/App')),
  'fe.split-button': live('fe.split-button', () => import('../../../../examples/fe.split-button/App')),
  'fe.steps': live('fe.steps', () => import('../../../../examples/fe.steps/App')),
  'fe.layout': live('fe.layout', () => import('../../../../examples/fe.layout/App')),
  'fe.domain-bar': live('fe.domain-bar', () => import('../../../../examples/fe.domain-bar/App')),
  'fe.page-outline': live('fe.page-outline', () => import('../../../../examples/fe.page-outline/App')),
  'fe.metadata-strip': live('fe.metadata-strip', () => import('../../../../examples/fe.metadata-strip/App')),
  'fe.showcase-stage': live('fe.showcase-stage', () => import('../../../../examples/fe.showcase-stage/App')),
  'fe.activity-rail': live('fe.activity-rail', () => import('../../../../examples/fe.activity-rail/App')),
  'fe.badge': live('fe.badge', () => import('../../../../examples/fe.badge/App')),
  'fe.button': live('fe.button', () => import('../../../../examples/fe.button/App')),
  'fe.chat-composer': live('fe.chat-composer', () => import('../../../../examples/fe.chat-composer/App')),
  'fe.checkbox': live('fe.checkbox', () => import('../../../../examples/fe.checkbox/App')),
  'fe.client-core': live('fe.client-core', () => import('./ClientCoreDemo')),
  'fe.data-table': live('fe.data-table', () => import('../../../../examples/fe.data-table/App')),
  'fe.dialog': live('fe.dialog', () => import('../../../../examples/fe.dialog/App')),
  'fe.disclosure': live('fe.disclosure', () => import('../../../../examples/fe.disclosure/App')),
  'fe.bottom-sheet': live('fe.bottom-sheet', () => import('../../../../examples/fe.bottom-sheet/App')),
  'fe.chip-bar': live('fe.chip-bar', () => import('../../../../examples/fe.chip-bar/App')),
  'fe.drawer': live('fe.drawer', () => import('../../../../examples/fe.drawer/App')),
  'fe.error-card': live('fe.error-card', () => import('../../../../examples/fe.error-card/App')),
  'fe.event-list': live('fe.event-list', () => import('../../../../examples/fe.event-list/App')),
  'fe.field': live('fe.field', () => import('../../../../examples/fe.field/App')),
  'fe.filter-bar': live('fe.filter-bar', () => import('../../../../examples/fe.filter-bar/App')),
  'fe.icon-button': live('fe.icon-button', () => import('../../../../examples/fe.icon-button/App')),
  'fe.ime': live('fe.ime', () => import('../../../../examples/fe.ime/App')),
  'fe.flow': live('fe.flow', () => import('../../../../examples/fe.flow/App')),
  'fe.math': live('fe.math', () => import('../../../../examples/fe.math/App')),
  'fe.nav-tree': live('fe.nav-tree', () => import('../../../../examples/fe.nav-tree/App')),
  'fe.overlay': live('fe.overlay', () => import('../../../../examples/fe.overlay/App')),
  'fe.popover': live('fe.popover', () => import('../../../../examples/fe.popover/App')),
  'fe.progress': live('fe.progress', () => import('../../../../examples/fe.progress/App')),
  'fe.resizable-split': live('fe.resizable-split', () => import('../../../../examples/fe.resizable-split/App')),
  'fe.region-overlay': live('fe.region-overlay', () => import('../../../../examples/fe.region-overlay/App')),
  'fe.safe-image': live('fe.safe-image', () => import('../../../../examples/fe.safe-image/App')),
  'fe.segmented-control': live('fe.segmented-control', () => import('../../../../examples/fe.segmented-control/App')),
  'fe.choice-group': live('fe.choice-group', () => import('../../../../examples/fe.choice-group/App')),
  'fe.slider': live('fe.slider', () => import('../../../../examples/fe.slider/App')),
  'fe.select': live('fe.select', () => import('../../../../examples/fe.select/App')),
  'fe.simple-markdown': live('fe.simple-markdown', () => import('../../../../examples/fe.simple-markdown/App')),
  'fe.status-badge': live('fe.status-badge', () => import('../../../../examples/fe.status-badge/App')),
  'fe.table': live('fe.table', () => import('../../../../examples/fe.table/App')),
  'fe.tabs': live('fe.tabs', () => import('../../../../examples/fe.tabs/App')),
  'fe.toast': live('fe.toast', () => import('../../../../examples/fe.toast/App')),
  'fe.tokens': live('fe.tokens', () => import('../../../../examples/fe.tokens/App')),
  'fe.tooltip': live('fe.tooltip', () => import('../../../../examples/fe.tooltip/App')),
  'fe.transcript': live('fe.transcript', () => import('../../../../examples/fe.transcript/App')),
  'fe.unified-diff-block': live('fe.unified-diff-block', () => import('../../../../examples/fe.unified-diff-block/App')),
  'fe.workspace-shell': live('fe.workspace-shell', async () => {
    const { default: Workspace } = await import('../../../../examples/fe.workspace-shell/App')
    return { default: function EmbeddedWorkspace() { return <Workspace embedded /> } }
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
