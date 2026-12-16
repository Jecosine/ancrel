import * as React from 'react'
import { ActionBar, Button, CopyButton, Dialog, ErrorCard, Inline, StatusBadge, Stack, Surface } from '@ancrel/ui'
import { normalizeProviderEndpoint, publicEndpoint } from './endpoint.js'
import { modeLabel } from './labels.js'
import { Check } from './icons.js'
import type {
  ConnectionProbeResult,
  FinalProbe,
  ModelProviderTransport,
  ModelSelection,
  ProbeError,
  ProviderConfig,
} from './contract.js'

function CheckedAt({ iso }: { iso: string }) {
  const [now, setNow] = React.useState(Date.now)
  React.useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(interval)
  }, [])
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000)
  return (
    <time dateTime={iso} title={iso}>
      {minutes < 1 ? 'Just now' : minutes < 60 ? minutes + ' min ago' : Math.floor(minutes / 60) + ' h ago'}
    </time>
  )
}

const errors = {
  malformed_url: ['Invalid endpoint', 'Check the base URL and remove operation paths.'],
  auth: ['Key rejected (401 or 403)', 'Replace the key and check access.'],
  not_found: ['Path not found (404)', 'Check the API version and catalog path.'],
  protocol: ['Unexpected response', 'Expected a JSON catalog. Check for an HTML login page.'],
  cors: ['Browser access blocked', 'Use a backend proxy or allow this origin.'],
  rate_limit: ['Rate limited (429)', 'Wait for the rate limit to reset before retrying.'],
  timeout: ['Timed out', 'Check service health and retry.'],
  network: ['Network unavailable', 'Check connectivity and retry.'],
} satisfies Record<ProbeError['code'], string[]>

export interface ProviderConnectionTesterProps {
  config: ProviderConfig
  transport: ModelProviderTransport
  draftVersion?: number | string
  disabled?: boolean
  smoke?: ModelSelection
  onResult?(result: FinalProbe): void
  onRecover?(code: ProbeError['code']): void
}
export function ProbeBadge({ result }: { result?: ConnectionProbeResult }) {
  if (result?.status === 'ok') {
    const unverified = !result.auth || result.auth === 'unverified'
    return (
      <StatusBadge
        status={unverified ? 'warning' : 'success'}
        label={
          unverified
            ? result.scope === 'catalog'
              ? 'Catalog reachable · key unverified'
              : 'Reachable · key unverified'
            : result.auth === 'not-required'
            ? 'No key required'
            : 'Connected'
        }
      />
    )
  }
  return result?.status === 'error' ? (
    <StatusBadge status="danger" label="Failed" />
  ) : (
    <StatusBadge status="neutral" label={result?.status === 'testing' ? 'Testing' : 'Not tested'} />
  )
}
export function ProviderConnectionTester({
  config,
  transport,
  draftVersion,
  disabled,
  smoke,
  onResult,
  onRecover,
}: ProviderConnectionTesterProps) {
  const [result, set] = React.useState<ConnectionProbeResult>({ status: 'idle' })
  const [confirm, ask] = React.useState(false)
  const pending = React.useRef<AbortController | null>(null)
  const safeConfig = publicEndpoint(config)
  const endpoint = normalizeProviderEndpoint(safeConfig)
  disabled = disabled || (config.baseUrl !== undefined && (!endpoint.baseUrl || !!endpoint.correction))
  const scope = JSON.stringify([safeConfig, draftVersion, smoke])
  React.useEffect(() => {
    set({ status: 'idle' })
    ask(false)
    return () => pending.current?.abort()
  }, [scope])
  function cancel() {
    pending.current?.abort()
    set({ status: 'idle' })
  }
  async function probe(inference = false) {
    if (disabled) return
    ask(false)
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    set({ status: 'testing' })
    const then = performance.now()
    let outcome: FinalProbe
    try {
      outcome = await transport.probeProvider(config, controller.signal, inference ? { smoke } : undefined)
    } catch {
      outcome = { status: 'error', error: { code: 'network', message: 'Check connectivity' } }
    }
    if (controller.signal.aborted) return
    controller.abort() // Expire any unread draft access when the operation settles.
    const measured = { latencyMs: Math.round(performance.now() - then), checkedAt: new Date().toISOString() }
    const code =
      outcome.status === 'error' && Object.hasOwn(errors, outcome.error.code) ? outcome.error.code : 'network'
    const safe: FinalProbe =
      outcome.status === 'ok'
        ? {
            ...measured,
            status: 'ok',
            auth: outcome.auth,
            scope: outcome.scope,
            ...(outcome.scope === 'catalog' && Number.isSafeInteger(outcome.modelCount) && outcome.modelCount! >= 0
              ? { modelCount: outcome.modelCount }
              : {}),
          }
        : {
            ...measured,
            status: 'error',
            scope: outcome.scope,
            error: { code, message: errors[code][0], hint: errors[code][1] },
          }
    set(safe)
    onResult?.(safe)
  }
  const busy = result.status === 'testing'
  const failure = result.status === 'error' ? result.error : undefined
  return (
    <Surface as="section" tone="panel" padding="inset" radius="panel" border="hairline" className="ac-ModelTester">
      <Stack gap="gap">
      <Inline justify="between" align="start" gap="snug">
        <Stack gap="tight" className="ac-ModelText">
          <strong>
            {config.label} · {modeLabel(config.mode)}
          </strong>
          <span className="ac-ModelMeta ac-ModelHost">{config.bindingId ?? endpoint.baseUrl ?? 'Invalid endpoint'}</span>
        </Stack>
        <span role="status">
          <ProbeBadge result={result} />
        </span>
      </Inline>
      {result.status === 'ok' && (
        <Stack as="ol" gap="snug" className="ac-ModelSteps" aria-label="Connection diagnostics">
          <Inline as="li" align="start" gap="snug" className="ac-ModelStep" data-state="done">
            <span className="ac-ModelStepMark" aria-hidden>
              <Check />
            </span>
            <Stack gap="none" className="ac-ModelStepText">
              <strong>Reachable</strong>
              <span className="ac-ModelMeta">
                {result.latencyMs} ms · {result.checkedAt && <CheckedAt iso={result.checkedAt} />}
              </span>
            </Stack>
          </Inline>
          <Inline
            as="li"
            align="start"
            gap="snug"
            className="ac-ModelStep"
            data-state={!result.auth || result.auth === 'unverified' ? 'warn' : 'done'}
          >
            <span className="ac-ModelStepMark" aria-hidden>
              {!result.auth || result.auth === 'unverified' ? '!' : <Check />}
            </span>
            <Stack gap="none" className="ac-ModelStepText">
              <strong>
                {!result.auth || result.auth === 'unverified'
                  ? 'Authentication not verified'
                  : result.auth === 'not-required'
                  ? 'Authentication skipped'
                  : 'Authenticated'}
              </strong>
              {result.scope === 'catalog' && <span className="ac-ModelMeta">Catalog reachable</span>}
            </Stack>
          </Inline>
          {result.modelCount !== undefined && (
            <Inline as="li" align="start" gap="snug" className="ac-ModelStep" data-state="done">
              <span className="ac-ModelStepMark" aria-hidden>
                <Check />
              </span>
              <Stack gap="none" className="ac-ModelStepText">
                <strong>Models listed</strong>
                <span className="ac-ModelMeta">{result.modelCount} models</span>
              </Stack>
            </Inline>
          )}
        </Stack>
      )}
      {failure && (
        <ErrorCard
          title={failure.message}
          detail={failure.hint}
          actions={
            <>
              {onRecover && (
                <Button size="sm" onClick={() => onRecover(failure.code)}>
                  Review settings
                </Button>
              )}
              <span className="ac-ModelCopy">
                <CopyButton text={failure.code + ' · ' + failure.hint} copyLabel="Copy diagnostic" />
              </span>
            </>
          }
        />
      )}
      <ActionBar justify="between" gap="snug">
        <Button disabled={disabled} loading={busy} loadingLabel="Testing…" onClick={() => probe()}>
          {failure ? 'Retry' : 'Test connection'}
        </Button>
        {busy ? (
          <Button onClick={cancel}>Cancel</Button>
        ) : (
          smoke && (
            <Button disabled={disabled} onClick={() => ask(true)}>
              Test inference
            </Button>
          )
        )}
      </ActionBar>
      <Dialog
        title="Run billable test?"
        open={confirm}
        onOpenChange={ask}
        footer={
          <ActionBar justify="end" gap="snug">
            <Button onClick={() => ask(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => probe(true)}>
              Confirm inference
            </Button>
          </ActionBar>
        }
      >
        This sends a paid request to {smoke?.modelId}.
      </Dialog>
      </Stack>
    </Surface>
  )
}
