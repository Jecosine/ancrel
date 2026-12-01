/** Allows HTTP(S), mailto, and relative references (including fragments). */
export function sanitizeHref(href: string): string | null {
  // Browsers discard some control characters while parsing schemes.
  if (Array.from(href).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null
  let value = href.trim()
  if (value.startsWith('<') && value.endsWith('>')) value = value.slice(1, -1).trim()
  if (!value || value.startsWith('//') || /[\\<>]/.test(value)) return null
  const scheme = /^([^/?#]*):/.exec(value)
  if (scheme && !/^(?:https?|mailto)$/i.test(scheme[1])) return null
  try {
    const parsed = scheme ? new URL(value) : new URL(value, 'https://example.invalid/')
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? value : null
  } catch {
    return null
  }
}
