import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as tester from './tester.js'
import { afterEach, expect, it, vi } from 'vitest'
import {
  ModelPicker,
  ProviderConfigForm,
  ProviderConnectionTester,
  ModelRoleMatrix,
  InferenceParamsPopover,
  type FinalProbe,
  type ModelCatalog,
  type ModelProviderTransport,
  type ProviderConfig,
} from './index.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const config: ProviderConfig = {
  id: 'cloud',
  label: 'Cloud',
  kind: 'openai-compatible',
  mode: 'backend-proxy',
  api: 'chat-completions',
  baseUrl: 'https://gateway.example/v1',
  secretState: 'configured-masked',
  secretHint: 'sk-...9f2a',
}
const transport: ModelProviderTransport = {
  async listModels(p) {
    return { providerId: p.id, discovery: 'complete', models: [] }
  },
  async probeProvider() {
    return { status: 'ok', auth: 'verified' }
  },
  async saveProvider(p) {
    return p
  },
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const fill = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } })
function pending<T>() {
  const calls: { signal: AbortSignal; resolve(value: T): void }[] = []
  return {
    calls,
    load: (_: ProviderConfig, signal: AbortSignal) => new Promise<T>((resolve) => calls.push({ signal, resolve })),
  }
}
it('cancels A → B → A probes by generation even when an adapter ignores abort', async () => {
  const { calls, load } = pending<FinalProbe>()
  const result = vi.fn()
  const probe = (v: string) => (
    <ProviderConnectionTester
      config={config}
      transport={{ ...transport, probeProvider: load }}
      draftVersion={v}
      onResult={result}
    />
  )
  const { rerender, unmount } = render(probe('A'))
  click('Test connection')
  rerender(probe('B'))
  click('Test connection')
  await act(async () => calls[1].resolve({ status: 'ok', scope: 'catalog', modelCount: 7, auth: 'unverified' }))
  await act(async () => calls[0].resolve({ status: 'ok', auth: 'verified' }))
  expect(screen.getByText(/key unverified/)).toBeTruthy()
  expect(screen.getByText(/7 models/)).toBeTruthy()
  rerender(probe('A'))
  expect(screen.queryByText(/7 models/)).toBeNull()
  click('Test connection')
  click('Cancel')
  await act(async () => calls[2].resolve({ status: 'ok', auth: 'verified' }))
  click('Test connection')
  unmount()
  expect(result).toHaveBeenCalledTimes(1)
  expect(calls.every((c) => c.signal.aborted)).toBe(true)
})
it('rejects stale catalogs and cancels independent refreshes on unmount', async () => {
  const { calls, load } = pending<ModelCatalog>()
  const adapter = { ...transport, listModels: load }
  const picker = (draftVersion: string) => (
    <ModelPicker draftVersion={draftVersion} providers={[config]} transport={adapter} onChange={() => {}} />
  )
  const { rerender, unmount } = render(picker('a'))
  click(/Choose model/)
  await waitFor(() => expect(calls).toHaveLength(1))
  rerender(picker('b'))
  await waitFor(() => expect(calls).toHaveLength(2))
  rerender(picker('a'))
  await waitFor(() => expect(calls).toHaveLength(3))
  for (const [i, id] of [
    [2, 'Current'],
    [1, 'Old B'],
    [0, 'Old A'],
  ] as const) {
    await act(async () =>
      calls[i].resolve({
        providerId: 'cloud',
        discovery: 'complete',
        models: [{ providerId: 'cloud', source: 'remote', label: id, id, capabilities: {} }],
      }),
    )
  }
  expect(screen.queryByText(/Old/)).toBeNull()
  expect(screen.getByText('Current')).toBeTruthy()
  click('Refresh models')
  await waitFor(() => expect(calls).toHaveLength(4))
  unmount()
  expect([0, 1, 3].every((i) => calls[i].signal.aborted)).toBe(true)
})
it('keeps replacement values out of public state, errors, logs, storage and clipboard', async () => {
  const sentinel = 'SENTINEL-ABCD1234'
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')]
  const reads: string[] = []
  const { container } = render(
    <ProviderConfigForm
      config={config}
      transport={transport}
      headerAllowlist={['authorization', 'x-project']}
      bindDraft={({ key, headers }) => ({
        ...transport,
        async probeProvider(p) {
          for (const edit of [key, headers.get('x-project')]) {
            if (edit?.action === 'replace') {
              reads.push(edit.read())
              expect(edit.read).toThrow()
            }
          }
          reads.push(JSON.stringify(p))
          return { status: 'error', error: { code: 'protocol', message: '<html>' + sentinel, hint: sentinel } }
        },
      })}
    />,
  )
  click('Replace')
  expect(screen.getByLabelText<HTMLInputElement>(/New key/).value).toBe('')
  fill(/New key/, sentinel)
  click('Custom headers')
  expect(screen.queryByLabelText('authorization')).toBeNull()
  fill('x-project', sentinel)
  click('Test connection')
  await screen.findByText('Unexpected response')
  click('Copy diagnostic')
  await screen.findByText('Copied')
  expect(reads).toEqual([sentinel, sentinel, JSON.stringify(config)])
  expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^protocol · Expected/))
  expect(
    JSON.stringify([
      container.outerHTML,
      writeText.mock.calls,
      localStorage,
      sessionStorage,
      ...logs.map((l) => l.mock.calls),
    ]),
  ).not.toContain(sentinel)
  click('Cancel')
  expect(screen.queryByLabelText(/New key/)).toBeNull()
  fill(/Base URL/, 'https://elsewhere.example/v1')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save provider' }).disabled).toBe(true)
  expect(screen.queryByText(config.secretHint!)).toBeNull()
  click('Clear')
  click('Clear key')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save provider' }).disabled).toBe(false)
  click('Undo')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Test connection' }).disabled).toBe(true)
})
it('requires confirmation for inference and omits model counts for handshake', async () => {
  const probeProvider = vi.fn(
    async () => ({ status: 'ok', scope: 'handshake', auth: 'not-required', modelCount: 2 } as const),
  )
  render(
    <ProviderConnectionTester
      config={config}
      transport={{ ...transport, probeProvider }}
      smoke={{ providerId: 'cloud', modelId: 'x' }}
    />,
  )
  click('Test inference')
  expect(probeProvider).not.toHaveBeenCalled()
  click('Confirm inference')
  await screen.findByText('No key required')
  expect(screen.queryByText(/2 models/)).toBeNull()
})
it('enforces role capabilities, validates bounds and commits explicit zero', async () => {
  const assign = vi.fn()
  const model = {
    id: 'Atlas',
    label: 'Atlas',
    source: 'custom' as const,
    providerId: 'cloud',
    capabilities: { tools: true },
  }
  render(
    <ModelRoleMatrix
      roles={[{ id: 'writer', label: 'Writer', requiredCapabilities: ['tools'] }]}
      value={{ roles: { writer: { providerId: 'cloud', modelId: 'Atlas' } } }}
      onChange={assign}
      transport={transport}
      providers={[config]}
      models={[model, { ...model, id: 'other', label: 'Other', capabilities: {} }]}
      parameters={() => ({ temperature: { min: 0, max: 1 } })}
    />,
  )
  click(/Writer model/)
  click(/^Other/)
  expect(assign).not.toHaveBeenCalled()
  fireEvent.keyDown(document, { key: 'Escape' })
  click(/Writer parameters/)
  expect(screen.queryByLabelText('Reasoning effort')).toBeNull()
  fill('Temperature', '1.2')
  click('Apply')
  expect(assign).not.toHaveBeenCalled()
  fill('Temperature', '0')
  click('Apply')
  expect(assign.mock.calls[0][0].roles.writer.params).toEqual({ temperature: 0 })
})
it('offers only Set key when no key exists and formats probe time', async () => {
  const bare = { ...config, secretState: 'unconfigured' } as ProviderConfig
  delete (bare as { secretHint?: string }).secretHint
  render(
    <ProviderConfigForm
      config={bare}
      transport={{ ...transport, probeProvider: async () => ({ status: 'ok', auth: 'verified' }) }}
      bindDraft={(access) => ({ ...transport, probeProvider: async () => (access, { status: 'ok' as const }) })}
    />,
  )
  expect(screen.getByText('No key set')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Set key' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  click('Test connection')
  const time = await screen.findByText('Just now')
  expect(time.getAttribute('title')).toMatch(/\.\d{3}Z$/)
  expect(time.getAttribute('datetime')).toBe(time.getAttribute('title'))
})

it('rejects pasted credentials before rendering children and expires pending reads', () => {
  const child = vi.spyOn(tester, 'ProviderConnectionTester')
  const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')]
  const writeText = vi.fn()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const { calls, load } = pending<FinalProbe>()
  let read: (() => string) | undefined
  render(
    <ProviderConfigForm
      config={config}
      transport={transport}
      bindDraft={({ key }) => {
        if (key.action === 'replace') read = key.read
        return { ...transport, probeProvider: load }
      }}
    />,
  )
  click('Replace')
  fill(/New key/, 'sentinel_private')
  click('Test connection')
  for (const url of [
    'https://sentinel_url_user:sentinel_url_pass@gateway.example/v1?api_key=sentinel_q#sentinel_f',
    'https://sentinel_user@gateway.example/v1',
    'https://gateway.example/v1?sentinel_query',
    'https://gateway.example/v1#sentinel_fragment',
  ]) {
    fill(/Base URL/, url)
    expect(screen.getByText(/Remove credentials/)).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>(/Base URL/).value).toBe('')
    for (const name of ['Test connection', 'Save provider'])
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true)
    expect(child.mock.calls.length).toBeGreaterThan(0)
    expect(
      JSON.stringify([
        child.mock.calls,
        document.body.outerHTML,
        localStorage,
        sessionStorage,
        writeText.mock.calls,
        ...logs.map((l) => l.mock.calls),
      ]),
    ).not.toContain('sentinel_')
    fill(/Base URL/, config.baseUrl!)
  }
  expect(calls[0].signal.aborted).toBe(true)
  expect(read).toThrow('Edit expired')
})

it.each([{ error: { code: 'auth' } }, { status: 401 }, { status: 403 }, new Error('network')])(
  'evicts unauthorized results, keeps transient snapshots and recovers (%j)',
  async (failure) => {
    const catalog = (id: string): ModelCatalog => ({
      providerId: 'cloud',
      discovery: 'complete',
      models: [{ providerId: 'cloud', id, label: id, source: 'remote', capabilities: {} }],
    })
    const listModels = vi
      .fn()
      .mockResolvedValueOnce(catalog('First'))
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(catalog('Recovered'))
    render(<ModelPicker providers={[config]} transport={{ ...transport, listModels }} onChange={() => {}} />)
    click(/Choose model/)
    await screen.findByText('First')
    click('Refresh models')
    await screen.findByText(/Refresh failed/)
    expect(!!screen.queryByText(/Last results/)).toBe(failure instanceof Error)
    expect(!!screen.queryByText('First')).toBe(failure instanceof Error)
    click('Refresh models')
    await screen.findByText('Recovered')
    expect(screen.queryByText(/Refresh failed/)).toBeNull()
    expect(screen.queryByText('First')).toBeNull()
  },
)

it('puts Reset in the label row, keeps the form unclipped and pairs Cancel/Apply in a divided action bar', () => {
  const change = vi.fn()
  render(
    <InferenceParamsPopover
      value={{ temperature: 0.5 }}
      support={{ temperature: { min: 0, max: 1 }, maxOutputTokens: 100 }}
      onChange={change}
    />,
  )
  click(/Parameters/)
  const popover = document.querySelector('.ac-ModelOverlay') as HTMLElement
  expect(popover.classList.contains('ac-ModelOverlay-panel')).toBe(true)
  const reset = screen.getByRole('button', { name: 'Reset temperature' })
  // Reset lives in the Field header, a sibling of the label, never beside the control.
  expect(reset.closest('.ac-FieldHeader')?.querySelector('label')?.textContent).toBe('Temperature')
  expect(screen.queryByRole('button', { name: 'Reset max output tokens' })).toBeNull()
  const widthBefore = screen.getByLabelText('Max output tokens').closest('.ac-Field')?.className
  fill('Max output tokens', '50')
  expect(screen.getByRole('button', { name: 'Reset max output tokens' }).closest('.ac-FieldHeader')).not.toBeNull()
  expect(screen.getByLabelText('Max output tokens').closest('.ac-Field')?.className).toBe(widthBefore)
  const apply = screen.getByRole('button', { name: 'Apply' })
  expect(apply.closest('[data-ac="ActionBar"]')?.previousElementSibling?.tagName).toBe('HR')
  click('Apply')
  expect(change).toHaveBeenCalledWith({ temperature: 0.5, maxOutputTokens: 50 })
})
