// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import {
  PolicyResolutionList,
  ScopePolicyMatrix,
  formatResolutionTime,
  type PolicyResolutionEvent,
  type PolicyTierOption,
  type ScopePolicyNode,
} from './index.js'

type Tier = 'low' | 'medium' | 'high' | 'all'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const tiers: readonly PolicyTierOption<Tier>[] = [
  { id: 'low', label: 'Low', tone: 'neutral' },
  { id: 'medium', label: 'Medium', tone: 'info' },
  { id: 'high', label: 'High', tone: 'warning' },
  { id: 'all', label: 'Everything', tone: 'success' },
]

const scopeNodes: readonly ScopePolicyNode<Tier>[] = [
  {
    id: 'host-local',
    kind: 'host',
    label: 'Local host',
    meta: 'this device',
    status: { status: 'success', label: 'Online' },
    children: [
      {
        id: 'ws-a',
        kind: 'workspace',
        label: 'Project A',
        meta: '/work/a',
        children: [
          { id: 'sess-1', kind: 'session', label: 'Session one', status: { status: 'info', label: 'Active' } },
          { id: 'sess-2', kind: 'session', label: 'Session two', meta: 'idle' },
        ],
      },
      { id: 'ws-b', kind: 'workspace', label: 'Project B', disabled: true },
    ],
  },
  { id: 'host-remote', kind: 'host', label: 'Paired host', meta: 'build-2' },
]

const defaultPolicy = { subscribed: true, tier: 'medium' as Tier }

function selectFor(path: string) {
  return screen.getByRole('combobox', { name: `${path} · Tier` })
}

it('renders a detailed matrix with columns, effective defaults and accessible control names', () => {
  const onOverrideChange = vi.fn()
  const onResetOverride = vi.fn()
  render(
    <ScopePolicyMatrix
      label="Subscriptions"
      scopeNodes={scopeNodes}
      tiers={tiers}
      defaultPolicy={defaultPolicy}
      onOverrideChange={onOverrideChange}
      onResetOverride={onResetOverride}
    />,
  )
  const table = screen.getByRole('table', { name: 'Subscriptions' })
  const headers = within(table).getAllByRole('columnheader').map(cell => cell.textContent)
  expect(headers).toEqual(['Scope', 'Subscribed', 'Tier', 'Source', 'Actions'])
  expect(within(table).getByText('Global default')).toBeTruthy()
  expect(within(table).getByText('Online')).toBeTruthy()
  expect(within(table).getByText('Active')).toBeTruthy()

  // Every row is expanded by default in the detailed matrix.
  expect(within(table).getByText('Project A')).toBeTruthy()
  expect(within(table).getByText('Session one')).toBeTruthy()
  expect(within(table).getByText('Session two')).toBeTruthy()
  expect(within(table).getByText('Paired host')).toBeTruthy()

  const local = screen.getByRole('checkbox', { name: 'Local host · Subscribe' }) as HTMLInputElement
  expect(local.checked).toBe(true)
  const sessionTier = selectFor('Local host / Project A / Session one') as HTMLSelectElement
  expect(sessionTier.value).toBe('medium')
  expect(sessionTier.disabled).toBe(false)
  expect([...sessionTier.options].map(option => option.textContent)).toEqual(['Low', 'Medium', 'High', 'Everything'])
  // Inherited rows state their origin in visible text.
  expect(within(table).getAllByText(/Inherited/).length).toBeGreaterThan(0)
  expect(within(table).getAllByText(/from Global default/).length).toBeGreaterThan(0)
  // Disabled scopes disable their controls.
  expect((screen.getByRole('checkbox', { name: 'Local host / Project B · Subscribe' }) as HTMLInputElement).disabled).toBe(true)
  expect((selectFor('Local host / Project B') as HTMLSelectElement).disabled).toBe(true)
})

it('resolves inheritance per field, keeps child overrides, and reports merged overrides', () => {
  const onOverrideChange = vi.fn()
  const onResetOverride = vi.fn()
  const overrides = {
    'ws-a': { subscribed: true, tier: 'high' as Tier },
    'sess-1': { tier: 'all' as Tier },
  }
  render(
    <ScopePolicyMatrix
      label="Subscriptions"
      scopeNodes={scopeNodes}
      tiers={tiers}
      defaultPolicy={{ subscribed: false, tier: 'low' }}
      overrides={overrides}
      onOverrideChange={onOverrideChange}
      onResetOverride={onResetOverride}
    />,
  )
  // ws-a is explicitly overridden; sess-2 inherits from ws-a; sess-1 has its own override.
  const projectRow = screen.getByText('Project A').closest('tr')!
  expect(within(projectRow).getByText('Override')).toBeTruthy()
  expect((within(projectRow).getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
  expect((selectFor('Local host / Project A') as HTMLSelectElement).value).toBe('high')

  const sessionTwoRow = screen.getByText('Session two').closest('tr')!
  expect(within(sessionTwoRow).getByText(/from Project A/)).toBeTruthy()
  expect((selectFor('Local host / Project A / Session two') as HTMLSelectElement).value).toBe('high')

  const sessionOneRow = screen.getByText('Session one').closest('tr')!
  expect(within(sessionOneRow).getByText('Override')).toBeTruthy()
  expect((sessionOneRow.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true)
  expect((selectFor('Local host / Project A / Session one') as HTMLSelectElement).value).toBe('all')

  // Parent row without override inherits the global default.
  const remoteRow = screen.getByText('Paired host').closest('tr')!
  expect(within(remoteRow).getByText(/from Global default/)).toBeTruthy()
  expect((within(remoteRow).getByRole('checkbox') as HTMLInputElement).checked).toBe(false)
  expect((selectFor('Paired host') as HTMLSelectElement).disabled).toBe(true)

  // Unchecking the parent keeps its explicit tier in the emitted override.
  fireEvent.click(within(projectRow).getByRole('checkbox'))
  expect(onOverrideChange).toHaveBeenLastCalledWith('ws-a', { subscribed: false, tier: 'high' })
  // Changing a child's tier carries its effective subscription state.
  fireEvent.change(selectFor('Local host / Project A / Session two'), { target: { value: 'low' } })
  expect(onOverrideChange).toHaveBeenLastCalledWith('sess-2', { subscribed: true, tier: 'low' })
  // Changing tier on an explicit override updates only that field in the payload.
  fireEvent.change(selectFor('Local host / Project A'), { target: { value: 'all' } })
  expect(onOverrideChange).toHaveBeenLastCalledWith('ws-a', { subscribed: true, tier: 'all' })

  // Reset is offered only for explicit overrides and names its path.
  const resetProject = within(projectRow).getByRole('button', { name: 'Reset to inherited: Local host / Project A' })
  fireEvent.click(resetProject)
  expect(onResetOverride).toHaveBeenCalledWith('ws-a')
  expect(within(sessionTwoRow).queryByRole('button', { name: /Reset to inherited/ })).toBeNull()
})

it('cascades a parent override only to descendants without their own override', () => {
  const props = {
    label: 'Subscriptions',
    scopeNodes,
    tiers,
    defaultPolicy: { subscribed: true, tier: 'medium' as Tier },
    onOverrideChange: vi.fn(),
    onResetOverride: vi.fn(),
  }
  const view = render(<ScopePolicyMatrix {...props} overrides={{ 'sess-1': { tier: 'high' as Tier } }} />)
  expect((selectFor('Local host / Project A / Session one') as HTMLSelectElement).value).toBe('high')
  expect((selectFor('Local host / Project A / Session two') as HTMLSelectElement).value).toBe('medium')

  // Parent unsubscribes; the sibling follows it while the child keeps its own tier override.
  view.rerender(
    <ScopePolicyMatrix
      {...props}
      overrides={{ 'ws-a': { subscribed: false, tier: 'low' as Tier }, 'sess-1': { tier: 'high' as Tier } }}
    />,
  )
  expect((selectFor('Local host / Project A / Session one') as HTMLSelectElement).value).toBe('high')
  expect((selectFor('Local host / Project A / Session one') as HTMLSelectElement).disabled).toBe(true)
  expect((selectFor('Local host / Project A / Session two') as HTMLSelectElement).value).toBe('low')
  expect((selectFor('Local host / Project A / Session two') as HTMLSelectElement).disabled).toBe(true)
  expect((screen.getByRole('checkbox', { name: 'Local host / Project A / Session two · Subscribe' }) as HTMLInputElement).checked).toBe(false)
  expect(screen.getByText('Session two').closest('tr')!.textContent).toContain('Inherited')

  // Re-subscribing the parent restores controls; the child override still wins.
  view.rerender(
    <ScopePolicyMatrix
      {...props}
      overrides={{ 'ws-a': { subscribed: true, tier: 'low' as Tier }, 'sess-1': { tier: 'high' as Tier } }}
    />,
  )
  expect((selectFor('Local host / Project A / Session one') as HTMLSelectElement).value).toBe('high')
  expect((selectFor('Local host / Project A / Session one') as HTMLSelectElement).disabled).toBe(false)
  expect((selectFor('Local host / Project A / Session two') as HTMLSelectElement).value).toBe('low')
  expect((selectFor('Local host / Project A / Session two') as HTMLSelectElement).disabled).toBe(false)
})

it('supports controlled and uncontrolled expansion with aria-controls', () => {
  const onExpandedChange = vi.fn()
  render(
    <ScopePolicyMatrix
      label="Subscriptions"
      scopeNodes={scopeNodes}
      tiers={tiers}
      defaultPolicy={defaultPolicy}
      defaultExpandedIds={['host-local']}
      onExpandedChange={onExpandedChange}
    />,
  )
  const projectToggle = screen.getByRole('button', { name: 'Expand Local host / Project A' })
  expect(projectToggle.getAttribute('aria-expanded')).toBe('false')
  // Collapsed child rows stay in the DOM but are hidden from layout and assistive tech.
  const sessionRow = document.getElementById(projectToggle.getAttribute('aria-controls')!.split(' ')[0])!
  expect(sessionRow.hidden).toBe(true)
  expect(document.getElementById(projectToggle.getAttribute('aria-controls')!.split(' ')[1])!.hidden).toBe(true)

  fireEvent.click(projectToggle)
  expect(onExpandedChange).toHaveBeenCalledWith('ws-a', true)
  expect(projectToggle.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('Session one').closest('tr')!.hidden).toBe(false)
  expect(sessionRow.hidden).toBe(false)

  fireEvent.click(projectToggle)
  expect(projectToggle.getAttribute('aria-expanded')).toBe('false')
})

it('renders a compact sidebar list with visible controls and Chinese labels', () => {
  const onOverrideChange = vi.fn()
  const onResetOverride = vi.fn()
  render(
    <ScopePolicyMatrix
      label="订阅范围"
      scopeNodes={scopeNodes}
      tiers={tiers}
      defaultPolicy={defaultPolicy}
      overrides={{ 'ws-a': { subscribed: true, tier: 'high' } }}
      variant="compact"
      onOverrideChange={onOverrideChange}
      onResetOverride={onResetOverride}
      labels={{
        defaultScope: '全局默认',
        subscribe: '订阅',
        tier: '档位',
        override: '覆盖',
        inherited: '继承',
        from: '自',
        defaultSource: '全局默认',
        resetToInherited: '恢复继承',
        expand: '展开',
        collapse: '收起',
      }}
    />,
  )
  expect(screen.queryByRole('table')).toBeNull()
  const list = screen.getByRole('list', { name: '订阅范围' })
  expect(within(list).getByText('全局默认')).toBeTruthy()
  expect(within(list).getByText('Project A')).toBeTruthy()
  expect(within(list).getByText('Session one')).toBeTruthy()
  const sessionCheckbox = within(list).getByRole('checkbox', { name: 'Local host / Project A / Session one · 订阅' })
  expect(sessionCheckbox).toBeTruthy()
  const sessionSelect = within(list).getByRole('combobox', { name: 'Local host / Project A / Session one · 档位' }) as HTMLSelectElement
  expect(sessionSelect.value).toBe('high')
  expect(sessionSelect.disabled).toBe(false)
  expect(within(list).getAllByText('覆盖').length).toBeGreaterThan(0)
  expect(within(list).getAllByText(/继承/).length).toBeGreaterThan(0)
  // Compact reset is an icon button with the same path-qualified accessible name.
  const reset = within(list).getByRole('button', { name: '恢复继承: Local host / Project A' })
  fireEvent.click(reset)
  expect(onResetOverride).toHaveBeenCalledWith('ws-a')
  fireEvent.click(sessionCheckbox)
  expect(onOverrideChange).toHaveBeenCalledWith('sess-1', { subscribed: false })
  // Expand/collapse works inside compact too.
  const toggle = within(list).getByRole('button', { name: '收起 Local host' })
  fireEvent.click(toggle)
  expect(within(list).getByRole('button', { name: '展开 Local host' }).getAttribute('aria-expanded')).toBe('false')
})

it('automatically degrades a detailed matrix when its container is narrow', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 420, 600))
  const view = render(
    <ScopePolicyMatrix label="Subscriptions" scopeNodes={scopeNodes} tiers={tiers} defaultPolicy={defaultPolicy} />,
  )
  expect(screen.queryByRole('table')).toBeNull()
  expect(view.container.querySelector('[data-variant="compact"]')).toBeTruthy()
  expect(screen.getByRole('list', { name: 'Subscriptions' })).toBeTruthy()
})

it('renders filter/actions slots, custom icons and row actions, and respects read-only callbacks', () => {
  const node = scopeNodes[0]
  render(
    <ScopePolicyMatrix
      label="Subscriptions"
      scopeNodes={scopeNodes}
      tiers={tiers}
      defaultPolicy={defaultPolicy}
      filter={<input aria-label="Event type filter" />}
      actions={<button type="button">Pause all</button>}
      renderIcon={item => <span data-testid={'scope-icon-' + item.id} />}
      renderRowActions={item => item.id === 'ws-a' ? <button type="button">Follow {item.id}</button> : null}
    />,
  )
  expect(screen.getByLabelText('Event type filter')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Pause all' })).toBeTruthy()
  expect(screen.getByTestId('scope-icon-' + node.id)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Follow ws-a' })).toBeTruthy()
  // Without handlers the matrix is presentation only.
  expect((screen.getByRole('checkbox', { name: 'Local host · Subscribe' }) as HTMLInputElement).disabled).toBe(true)
  expect(selectFor('Local host').hasAttribute('disabled')).toBe(true)
})

it('renders an empty state and SSR output', () => {
  const view = render(<ScopePolicyMatrix label="Empty" scopeNodes={[]} tiers={tiers} />)
  expect(screen.getByText('No scopes')).toBeTruthy()
  view.rerender(<ScopePolicyMatrix label="Empty" scopeNodes={[]} tiers={tiers} emptyState={<span>Nothing to configure</span>} />)
  expect(screen.getByText('Nothing to configure')).toBeTruthy()
  const html = renderToString(
    <ScopePolicyMatrix label="SSR" scopeNodes={scopeNodes} tiers={tiers} defaultPolicy={defaultPolicy} />,
  )
  expect(html).toContain('<table')
  expect(html).toContain('Local host / Project A / Session one · Subscribe')
})

/* ------------------------------------------------------------------ PolicyResolutionList */

const events: readonly PolicyResolutionEvent[] = [
  {
    id: 'e1',
    at: 1700000000000,
    scopeId: 'sess-1',
    scopePath: 'Local host / Project A / Session one',
    eventKind: 'status',
    summary: 'Session became active',
    outcome: 'delivered',
    outcomeLabel: 'Delivered',
    outcomeTone: 'success',
    matchedRule: 'Project A · High',
    detail: 'Matched the session override.',
  },
  {
    id: 'e2',
    at: '09:15:00',
    scopeId: 'ws-b',
    scopePath: 'Local host / Project B',
    eventKind: 'update',
    outcome: 'suppressed',
    outcomeLabel: 'Suppressed',
    outcomeTone: 'neutral',
  },
]

it('renders resolution events with outcome, scope, rule and deterministic time text', () => {
  render(<PolicyResolutionList label="Recent resolutions" events={events} />)
  const section = screen.getByRole('region', { name: 'Recent resolutions' })
  const items = within(section).getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(items[0].getAttribute('data-outcome')).toBe('delivered')
  expect(within(items[0]).getByText('Delivered')).toBeTruthy()
  expect(within(items[0]).getByText('status')).toBeTruthy()
  expect(within(items[0]).getByText('Local host / Project A / Session one')).toBeTruthy()
  expect(within(items[0]).getByText('Session became active')).toBeTruthy()
  expect(within(items[0]).getByText('Project A · High')).toBeTruthy()
  expect(within(items[0]).getByText('Matched the session override.')).toBeTruthy()
  expect(within(items[0]).getByText('22:13:20 UTC')).toBeTruthy()
  expect(within(items[1]).getByText('09:15:00')).toBeTruthy()
})

it('renders empty resolution lists, custom empty state and formats times', () => {
  expect(formatResolutionTime('09:15:00')).toBe('09:15:00')
  expect(formatResolutionTime(1700000000000)).toBe('22:13:20 UTC')
  const view = render(<PolicyResolutionList label="Recent" events={[]} />)
  expect(screen.getByText('No recent events')).toBeTruthy()
  view.rerender(<PolicyResolutionList label="Recent" events={[]} emptyState={<span>Quiet so far</span>} />)
  expect(screen.getByText('Quiet so far')).toBeTruthy()
})
