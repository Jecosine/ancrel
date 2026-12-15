import type { ProviderConfig } from './contract.js'

export interface EndpointPreview {
  baseUrl?: string
  correction?: string
  discovery: string
  inference: string
}

export function unsafeEndpoint(value: string) {
  return /[@?#]/.test(value)
}

export function publicEndpoint(config: ProviderConfig): ProviderConfig {
  return config.baseUrl && unsafeEndpoint(config.baseUrl) ? { ...config, baseUrl: '' } : config
}

const local = /^(?:localhost|127\.0\.0\.1|\[::1\])$/
const dns = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$/
const ipv4 = /^(?:[1-9]?[0-9]{1,2}\.){3}[1-9]?[0-9]{1,2}$/

export function normalizeProviderEndpoint(config: ProviderConfig, modelId = '{model}'): EndpointPreview {
  const invalid = {
    discovery: 'Use HTTPS or a local loopback HTTP base URL',
    inference: 'Omit credentials, query parameters, fragments and dot segments',
  }
  if (config.bindingId !== undefined)
    return {
      discovery: 'Binding · ' + config.bindingId,
      inference: config.mode === 'local-daemon' ? 'Local daemon' : 'Managed by host',
    }
  const raw = config.baseUrl
  if (!raw || raw.length > 2048 || unsafeEndpoint(raw)) return invalid
  // Parse the original path before any browser URL canonicalization.
  const match =
    /^(https?):\/\/(\[::1\]|[a-zA-Z0-9.-]+)(?::([1-9][0-9]{0,4}))?(\/(?:[\w.~:!$&'()*+,;=/-]|%[\da-fA-F]{2})*)?$/.exec(
      raw,
    )
  if (!match) return invalid
  const [, scheme, host, port, pathname = ''] = match
  const address = ipv4.test(host) && host.split('.').every((n) => String(Number(n)) === n && Number(n) <= 255)
  if (
    (!local.test(host) && (scheme !== 'https' || !(dns.test(host) || address))) ||
    Number(port) > 65535 ||
    /\/(?:\.|%2[eE]){1,2}(?:\/|$)/.test(pathname)
  )
    return invalid
  const path = pathname.replace(/\/+$/, '')
  const trimmed = path
    .replace(/\/(?:chat\/completions|responses|messages|models)$/, '')
    .replace(/(?:\/v1){2,}$/, '/v1')
  const version = config.kind === 'gemini' ? '/v1beta' : '/v1'
  const suffix =
    !trimmed || ((config.kind === 'anthropic' || config.kind === 'gemini') && !trimmed.endsWith(version))
      ? version
      : ''
  const baseUrl = raw.slice(0, raw.length - pathname.length) + trimmed + suffix
  const leaf =
    config.kind === 'anthropic'
      ? '/messages'
      : config.kind === 'gemini'
      ? '/models/' + encodeURIComponent(modelId.replace(/^models\//, '')) + ':generateContent'
      : config.api === 'responses'
      ? '/responses'
      : '/chat/completions'
  return {
    baseUrl: trimmed !== path ? undefined : baseUrl,
    correction: baseUrl !== raw ? baseUrl : undefined,
    discovery: 'GET ' + baseUrl + '/models',
    inference: 'POST ' + baseUrl + leaf,
  }
}

export function validModelId(value: string) {
  return (
    !!value &&
    Array.from(value).length <= 512 &&
    value === value.trim() &&
    !Array.from(value).some(
      (c) => c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 127 && c.charCodeAt(0) <= 159) || c === '\ufeff',
    )
  )
}
