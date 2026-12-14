import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Resolve the public client and transcript entries from the isolated, tarball-installed consumer.
const fixture = process.env.ANCREL_CONSUMER_DIR
if (!fixture) throw new Error('Run pnpm test:consumers to install the consumer')
const workspace = resolve(fixture, 'node_modules/@ancrel/workspace')
const { exports: entries } = JSON.parse(readFileSync(resolve(workspace, 'package.json'), 'utf8'))
export default defineConfig({
  resolve: { alias: {
    '@ancrel/client-core': resolve(fixture, 'node_modules/@ancrel/client-core'),
    '@ancrel/workspace/transcript': resolve(workspace, entries['./transcript'].import),
  } },
  test: { include: ['examples/consumers/rsi-vectors/*.test.ts'] },
})
