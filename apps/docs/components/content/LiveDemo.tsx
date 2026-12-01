'use client'

import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

// Explicit chunks let each page load only the fixture it demonstrates.
const demos: Record<string, ComponentType> = {
  'fe.activity-rail': dynamic(() => import('../../../../examples/fe.activity-rail/App')),
  'fe.badge': dynamic(() => import('../../../../examples/fe.badge/App')),
  'fe.button': dynamic(() => import('../../../../examples/fe.button/App')),
  'fe.checkbox': dynamic(() => import('../../../../examples/fe.checkbox/App')),
  'fe.field': dynamic(() => import('../../../../examples/fe.field/App')),
  'fe.icon-button': dynamic(() => import('../../../../examples/fe.icon-button/App')),
  'fe.ime': dynamic(() => import('../../../../examples/fe.ime/App')),
  'fe.resizable-split': dynamic(() => import('../../../../examples/fe.resizable-split/App')),
  'fe.safe-image': dynamic(() => import('../../../../examples/fe.safe-image/App')),
  'fe.select': dynamic(() => import('../../../../examples/fe.select/App')),
  'fe.status-badge': dynamic(() => import('../../../../examples/fe.status-badge/App')),
  'fe.table': dynamic(() => import('../../../../examples/fe.table/App')),
  'fe.tokens': dynamic(() => import('../../../../examples/fe.tokens/App')),
  'fe.workspace-shell': dynamic(() => import('../../../../examples/fe.workspace-shell/App')),
}

export function LiveDemo({ id }: { id: string }) {
  const Example = demos[id]
  if (!Example) throw new Error('Missing live demo for ' + id)
  return <div className="ac-docs-demo"><Example /></div>
}
