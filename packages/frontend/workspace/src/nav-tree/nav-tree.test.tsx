import { createRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NavTree } from './index.js'
import type { NavTreeNode, NavTreeProps } from './types.js'

afterEach(cleanup)

const sampleNodes: NavTreeNode[] = [
  { id: 'overview', label: 'Overview', href: '/docs', icon: <span>O</span> },
  {
    id: 'frontend',
    label: 'Frontend',
    count: 3,
    children: [
      {
        id: 'ui',
        label: 'UI',
        count: 2,
        children: [
          { id: 'button', label: 'Button', href: '/docs/ui/button' },
          { id: 'field', label: 'Field', href: '/docs/ui/field' },
        ],
      },
      {
        id: 'workspace',
        label: 'Workspace',
        count: 1,
        children: [
          { id: 'nav-tree', label: 'NavTree', href: '/docs/workspace/nav-tree' },
        ],
      },
    ],
  },
  {
    id: 'files',
    label: 'Changed files',
    defaultOpen: true,
    children: [
      { id: 'rail.css', label: 'rail.css' },
      { id: 'locked.css', label: 'locked.css', disabled: true },
    ],
  },
]

it('renders a named nav landmark when aria-label is provided and a safe div container when omitted', () => {
  const ref = createRef<HTMLElement>()
  const view = render(<NavTree ref={ref} aria-label="Page tree" heading="Documentation" nodes={sampleNodes} activeId="field" />)
  expect(screen.getByRole('navigation', { name: 'Page tree' })).toBe(ref.current)
  expect(ref.current?.dataset.ac).toBe('NavTree')
  expect(screen.getByText('Documentation')).toBeTruthy()

  view.rerender(<NavTree nodes={sampleNodes} activeId="field" />)
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('auto-expands ancestor groups of the active leaf and toggles uncontrolled groups', () => {
  const onExpandedChange = vi.fn()
  const view = render(
    <NavTree aria-label="Docs" nodes={sampleNodes} activeId="/docs/ui/field" onExpandedChange={onExpandedChange} />,
  )

  const field = screen.getByRole('link', { name: 'Field' })
  expect(field.getAttribute('aria-current')).toBe('page')

  const detailsBySummary = (text: string) =>
    screen.getByText(text).closest('details') as HTMLDetailsElement

  expect(detailsBySummary('Frontend').open).toBe(true)
  expect(detailsBySummary('UI').open).toBe(true)
  expect(detailsBySummary('Workspace').open).toBe(false)

  // Collapsed count attribute is present and summary textContent remains clean
  const workspaceSummary = screen.getByText('Workspace').closest('summary')!
  expect(workspaceSummary.textContent).toBe('Workspace')
  expect(workspaceSummary.getAttribute('data-count')).toBe('1')
  expect(workspaceSummary.getAttribute('data-count-visibility')).toBe('collapsed')

  // Toggling Workspace open and UI closed
  fireEvent.click(workspaceSummary)
  expect(detailsBySummary('Workspace').open).toBe(true)
  expect(onExpandedChange).toHaveBeenCalledWith('workspace', true)

  const uiSummary = screen.getByText('UI').closest('summary')!
  fireEvent.click(uiSummary)
  expect(detailsBySummary('UI').open).toBe(false)

  // Moving activeId back into a closed branch re-expands its ancestors
  view.rerender(<NavTree aria-label="Docs" nodes={sampleNodes} activeId="button" onExpandedChange={onExpandedChange} />)
  expect(detailsBySummary('UI').open).toBe(true)
})

it('supports controlled expandedIds, countVisibility modes, custom renderLink, and button leaves', () => {
  const onSelect = vi.fn()
  const onExpandedChange = vi.fn()
  const renderLink: NavTreeProps['renderLink'] = (props, node) => (
    <a {...props} data-router-id={node.id} onClick={e => { e.preventDefault(); props.onClick?.(e) }} />
  )

  const view = render(
    <NavTree
      aria-label="Workspace tree"
      nodes={sampleNodes}
      activeId="rail.css"
      expandedIds={['files']}
      countVisibility="never"
      onExpandedChange={onExpandedChange}
      onSelect={onSelect}
      renderLink={renderLink}
    />,
  )

  const frontendSummary = screen.getByText('Frontend').closest('summary')!
  expect(frontendSummary.hasAttribute('data-count')).toBe(false)
  expect((frontendSummary.closest('details') as HTMLDetailsElement).open).toBe(false)

  fireEvent.click(frontendSummary)
  expect(onExpandedChange).toHaveBeenCalledWith('frontend', true)
  // Remains closed until controlled prop updates
  expect((frontendSummary.closest('details') as HTMLDetailsElement).open).toBe(false)

  const overview = screen.getByRole('link', { name: 'Overview' })
  expect(overview.getAttribute('data-router-id')).toBe('overview')
  fireEvent.click(overview)
  expect(onSelect).toHaveBeenCalledWith('overview', expect.any(Object))

  const railBtn = screen.getByRole('button', { name: 'rail.css' })
  expect(railBtn.getAttribute('aria-current')).toBe('page')
  fireEvent.click(railBtn)
  expect(onSelect).toHaveBeenCalledWith('rail.css', expect.any(Object))

  const lockedBtn = screen.getByRole('button', { name: 'locked.css' })
  expect(lockedBtn.hasAttribute('disabled')).toBe(true)
  fireEvent.click(lockedBtn)
  expect(onSelect).toHaveBeenCalledTimes(2)

  view.rerender(
    <NavTree aria-label="Workspace tree" nodes={sampleNodes} countVisibility="always" expandedIds={['frontend']} />,
  )
  expect(screen.getByText('Frontend').closest('summary')?.getAttribute('data-count-visibility')).toBe('always')
})

it('gives the controlled collection sole ownership over node-level expansion', () => {
  const nodes = [{ id: 'group', open: true, label: 'Group', children: [{ id: 'a', label: 'Leaf' }] }]
  const change = vi.fn()
  const view = render(<NavTree nodes={nodes} expandedIds={[]} activeId="a" onExpandedChange={change} />)
  const group = screen.getByText('Group').closest('details')!
  expect(group.open).toBe(false)
  fireEvent.click(screen.getByText('Group'))
  expect(change).toHaveBeenCalledWith('group', true)
  expect(group.open).toBe(false)
  view.rerender(<NavTree nodes={nodes} />)
  expect(group.open).toBe(true)
})

it('reopens active ancestors on navigation and reveals only in the local scrollport', () => {
  const ref = createRef<HTMLElement>()
  const view = render(<NavTree ref={ref} nodes={sampleNodes} activeId="button" revealActive />)
  const group = screen.getByText('UI').closest('details')!
  fireEvent.click(screen.getByText('UI'))
  expect(group.open).toBe(false)
  vi.spyOn(ref.current!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100))
  vi.spyOn(screen.getByText('Field').closest('a')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 140, 100, 30))
  view.rerender(<NavTree ref={ref} nodes={sampleNodes} activeId="field" revealActive />)
  expect(group.open).toBe(true)
  expect(ref.current!.scrollTop).toBe(70)
  expect(view.container.scrollTop).toBe(0)
})
