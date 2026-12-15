import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { reportTests } from './e2e-report.mjs'

const string = { type: 'string' }
const { values: { shard, total, tier }, positionals: [file] } = parseArgs({
  allowPositionals: true, options: { shard: string, total: string, tier: string },
})
const seconds = ms => (ms / 1000).toFixed(2) + 's'
console.log(`### Playwright ${shard}/${total} · ANCREL_AXE_TIER=${tier}\n`)
const report = JSON.parse(readFileSync(file, 'utf8'))
const { duration, expected, unexpected, skipped, flaky } = report.stats
console.log(`Wall time **${seconds(duration)}** · ${expected} passed · ${unexpected} failed · ${skipped} skipped · ${flaky} flaky`)
console.log('\n#### Five slowest tests\n')
const slowest = reportTests(report).sort((a, b) => b.duration - a.duration).slice(0, 5)
for (const test of slowest) {
  const title = test.id.replaceAll('`', "'").replace(/\s+/g, ' ')
  console.log(`- ${seconds(test.duration)} — \`${title}\``)
}
