import { useState } from 'react'
import { NavTree, type NavTreeCountVisibility, type NavTreeNode } from '@ancrel/workspace'

const nodes: NavTreeNode[] = [
  { id: 'overview', label: 'Overview', href: '#overview' },
  {
    id: 'frontend',
    label: 'Frontend',
    count: 3,
    defaultOpen: true,
    children: [
      { id: 'button', label: 'Button', href: '#button' },
      { id: 'field', label: 'Field', href: '#field' },
      { id: 'nav-tree', label: 'NavTree', href: '#nav-tree' },
    ],
  },
  {
    id: 'backend',
    label: 'Backend',
    count: 2,
    children: [
      { id: 'task-runtime', label: 'Task Runtime', href: '#task-runtime' },
      { id: 'rsi-kernel', label: 'RSI Kernel', href: '#rsi-kernel' },
    ],
  },
]

export function Sample({ countVisibility, heading }: {
  countVisibility: NavTreeCountVisibility
  heading: string
}) {
  const [active, setActive] = useState('field')
  return (
    <NavTree
      heading={heading}
      countVisibility={countVisibility}
      nodes={nodes}
      activeId={active}
      onSelect={(id, event) => {
        event.preventDefault()
        setActive(id)
      }}
    />
  )
}
