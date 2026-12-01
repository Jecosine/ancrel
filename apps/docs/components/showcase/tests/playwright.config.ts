import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import base from '../../../playwright.config'

export default defineConfig({
  ...base, testDir: '.', testMatch: 'routes.spec.ts', outputDir: '../../../test-results/showcase',
  webServer: { ...base.webServer, command: 'node e2e/static-server.mjs', url: base.use!.baseURL as string,
    cwd: fileURLToPath(new URL('../../../', import.meta.url)) },
})
