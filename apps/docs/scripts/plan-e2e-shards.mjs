import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import weights from '../e2e/shard-weights.json' with { type: 'json' }
import { reportTests } from './e2e-report.mjs'

const sentinel = /client-core|reading position.*workspace-shell|editorial keeps .*offset|pastes native page copies|released button example/
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const ids = tests => tests.map(test => test.id).sort()

function listOrder(a, b) {
  return Number(sentinel.test(b.title)) - Number(sentinel.test(a.title)) ||
    compare(a.file, b.file) || a.line - b.line || a.column - b.column || compare(a.id, b.id)
}

function weight(test, tier) {
  const measured = weights[tier][test.id]
  if (measured !== undefined) return measured
  if (/audits routes|fits and audits pages/.test(test.title)) return tier === 'full' ? 12000 : 6000
  return 3000
}

export function plan(tests, tier, total) {
  assert(tier === 'pr' || tier === 'full', 'Invalid --tier (pr or full)')
  assert(Number.isSafeInteger(total) && total > 0 && total <= tests.length, 'Invalid --total for discovered suite')
  const shards = Array.from({ length: total }, () => ({ ms: 0, tests: [] }))
  const ranked = tests.map(test => ({ test, ms: weight(test, tier) }))
  ranked.sort((a, b) => b.ms - a.ms || compare(a.test.id, b.test.id))
  for (const { test, ms } of ranked) {
    assert(Number.isFinite(ms) && ms > 0, 'Invalid weight for ' + test.id)
    const target = shards.reduce((best, shard) => shard.ms < best.ms ? shard : best)
    target.tests.push(test)
    target.ms += ms
  }

  const assigned = shards.flatMap(shard => shard.tests)
  assert(shards.every(shard => shard.tests.length), 'Empty shard')
  assert.equal(new Set(ids(assigned)).size, assigned.length, 'Duplicate test identity')
  assert.deepEqual(ids(assigned), ids(tests), 'Incomplete shard partition')
  return shards.map(shard => shard.tests.sort(listOrder))
}

export function testList(tests) {
  return tests.map(({ project, file, line, column, title }) =>
    `[${project}] › ${file}:${line}:${column} › ${title}\n`).join('')
}

function discover(tier, list) {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  const args = [cli, 'test', '--list', '--reporter=json', '--forbid-only']
  if (list) args.push('--test-list', list)
  const env = { ...process.env, ANCREL_AXE_TIER: tier }
  // Keep discovery on stdout even if the CI test step exports a report path.
  delete env.PLAYWRIGHT_JSON_OUTPUT_NAME
  delete env.PLAYWRIGHT_JSON_OUTPUT_FILE
  const json = execFileSync(process.execPath, args, {
    cwd: resolve(import.meta.dirname, '..'), env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  })
  return reportTests(JSON.parse(json))
}

export function options(args) {
  const string = { type: 'string' }
  const { values } = parseArgs({ args, options: { tier: string, total: string, shard: string, out: string } })
  assert(values.tier === 'pr' || values.tier === 'full', 'Invalid --tier (pr or full)')
  for (const key of ['total', 'shard']) {
    assert(/^[1-9]\d*$/.test(values[key]) && Number.isSafeInteger(Number(values[key])), 'Invalid --' + key)
  }
  assert(Number(values.shard) <= Number(values.total), 'Invalid --shard (exceeds --total)')
  assert(values.out, 'Missing --out')
  return { tier: values.tier, total: Number(values.total), shard: Number(values.shard), out: resolve(values.out) }
}

if (import.meta.main) {
  const { tier, total, shard, out } = options(process.argv.slice(2))
  const tests = discover(tier)
  const selected = plan(tests, tier, total)[shard - 1]
  writeFileSync(out, testList(selected))
  // Playwright filters by project and full title path, ignoring source coordinates.
  assert.deepEqual(ids(discover(tier, out)), ids(selected), 'Playwright resolved an unexpected set of tests')
  console.log(`${tier} shard ${shard}/${total} selected ${selected.length} of ${tests.length} tests`)
}
