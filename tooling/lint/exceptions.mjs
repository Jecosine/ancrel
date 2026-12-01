import manifest from './package.json' with { type: 'json' }

// The policy version is the current stable Ancrel release. Prereleases of
// that same version have already expired, irrespective of build metadata.
const numeric = '(0|[1-9][0-9]*)'
const identifier = '(?:0|[1-9][0-9]*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)'
const version = new RegExp('^' + [numeric, numeric, numeric].join('\\.') +
  '(?:-(' + identifier + '(?:\\.' + identifier + ')*))?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$')
const current = manifest.version.split('.').map(BigInt)

function expired(match) {
  for (let i = 0; i < current.length; i++) {
    const part = BigInt(match[i + 1])
    if (part !== current[i]) return part < current[i]
  }
  return true
}

export function parseException(text, rules) {
  if (!/^\s*ac-lint-allow\b/.test(text)) return null
  const fields = text.trim().match(/^ac-lint-allow\s+(\S+)\s+--\s+reason:\s*(.+?)\s+owner:\s*(\S+)\s+expires:\s*(\S+)$/s)
  if (!fields || !fields[2].trim() || /\b(?:owner|expires):/.test(fields[2])) {
    return { error: 'Expected a rule, reason, owner and SemVer expiry.' }
  }
  const [, rule, reason, owner, expires] = fields
  if (!rules.includes(rule)) return { error: 'Unknown exception rule ' + rule }
  const match = expires.match(version)
  if (!match) return { error: 'Invalid SemVer expiry ' + expires }
  if (expired(match)) return { error: 'Exception expired at ' + expires + ' (current ' + manifest.version + ')' }
  return { rule, reason, owner, expires }
}
