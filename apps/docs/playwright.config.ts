import { resolveReleaseVersion } from '../../tooling/catalog/release.mjs'
import { defineConfig } from '@playwright/test'

const port = process.env.ANCREL_E2E_PORT || '4174'
const baseURL = 'http://127.0.0.1:' + port + '/v/' + (resolveReleaseVersion()) + '/'
export default defineConfig({
  testDir: '.',
  testMatch: ['e2e/geometry.spec.ts', 'e2e/model.spec.ts', 'e2e/docs.spec.ts', 'e2e/responsive.spec.ts', 'components/showcase/tests/routes.spec.ts'],
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  use: { baseURL, viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }, { name: 'webkit', use: { browserName: 'webkit' } }],
  webServer: { command: 'node e2e/static-server.mjs', url: baseURL, reuseExistingServer: false },
})
