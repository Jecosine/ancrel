import { cssVar, cssVarName, type SysTokenPath } from '@ancrel/tokens'

export function Sample({ token }: { token: SysTokenPath }) {
  return <div><svg width="40" height="24" aria-hidden="true"><rect width="100%" height="100%" fill={cssVar(token)} /></svg>{' '}
    <code>{cssVarName(token)}</code></div>
}
