import { test } from '@playwright/test'

const tier = process.env.ANCREL_AXE_TIER || 'full'
if (tier !== 'pr' && tier !== 'full') {
  throw new Error(`Invalid ANCREL_AXE_TIER "${tier}". Expected "pr" or "full".`)
}

// PRs cover each route in Chromium. Responsive tests add only distinct states
// at the narrowest and widest viewports. All other checks run in both tiers.
export const fullAxe = tier === 'full'

export function runAxe(width?: number) {
  return fullAxe || (test.info().project.name === 'chromium' &&
    (width === undefined || width === 320 || width === 1440))
}
