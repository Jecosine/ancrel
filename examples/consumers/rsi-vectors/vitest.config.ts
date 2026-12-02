import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Resolve the public client entry from the isolated, tarball-installed consumer.
const fixture = process.env.ANCREL_CONSUMER_DIR
if (!fixture) throw new Error('Run pnpm test:consumers to install the consumer')
export default defineConfig({
  resolve: { alias: { '@ancrel/client-core': resolve(fixture, 'node_modules/@ancrel/client-core') } },
  test: { include: ['examples/consumers/rsi-vectors/*.test.ts'] },
})
