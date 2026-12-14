import metadata from './release.json' with { type: 'json' }

export const DEFAULT_RELEASE = metadata.release

export function resolveReleaseVersion(env = process.env) {
  const value = env.ANCREL_RELEASE ?? DEFAULT_RELEASE
  if (!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.+-]+)?$/.test(value)) throw new Error('Invalid ANCREL_RELEASE: ' + value)
  return value
}
