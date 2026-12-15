import type { ProviderConfig } from './contract.js'

export interface EndpointPreview {
  baseUrl?: string
  correction?: string
  discovery: string
  inference: string
}

export function normalizeProviderEndpoint(config: ProviderConfig, modelId = '{model}'): EndpointPreview {
  const invalid = {
    discovery: 'Enter a valid HTTP or HTTPS base URL',
    inference: 'Omit user information, query and fragment',
  }
  if (config.bindingId !== undefined)
    return {
      discovery: 'Binding · ' + config.bindingId,
      inference: config.mode === 'local-daemon' ? 'Local daemon' : 'Managed by host',
    }
  const raw = config.baseUrl
  if (
    !raw ||
    raw.length > 2048 ||
    !/^https?:\/\/[^/?#@\\\s]+(?:\/[^?#\\\s]*)?$/.test(raw) ||
    /%(?![\da-f]{2})|[^\w.~:/[\]!$&'()*+,;=%@-]/i.test(raw)
  )
    return invalid
  try {
    const url = new URL(raw)
    const path = url.pathname.replace(/\/+$/, '')
    const trimmed = path
      .replace(/\/(?:chat\/completions|responses|messages|models)$/, '')
      .replace(/(?:\/v1){2,}$/, '/v1')
    const version = config.kind === 'gemini' ? '/v1beta' : '/v1'
    const suffix =
      !trimmed || ((config.kind === 'anthropic' || config.kind === 'gemini') && !trimmed.endsWith(version))
        ? version
        : ''
    const baseUrl = url.origin + trimmed + suffix
    const leaf =
      config.kind === 'anthropic'
        ? '/messages'
        : config.kind === 'gemini'
        ? '/models/' + encodeURIComponent(modelId.replace(/^models\//, '')) + ':generateContent'
        : config.api === 'responses'
        ? '/responses'
        : '/chat/completions'
    return {
      baseUrl,
      correction: trimmed !== path || suffix ? baseUrl : undefined,
      discovery: 'GET ' + baseUrl + '/models',
      inference: 'POST ' + baseUrl + leaf,
    }
  } catch {
    return invalid
  }
}

export function validModelId(value: string) {
  return (
    !!value &&
    Array.from(value).length <= 512 &&
    value === value.trim() &&
    !Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
}
