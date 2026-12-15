import assert from 'node:assert/strict'
import { test } from 'node:test'
import weights from '../e2e/shard-weights.json' with { type: 'json' }
import { reportTests } from './e2e-report.mjs'
import { options, plan, testList } from './plan-e2e-shards.mjs'

// Replay the benchmark without needing the generated model or a Next build.
const sample = Object.keys(weights.full).map((id, line) => {
  const [project, file, ...titles] = id.split(' › ')
  return { id, project, file, line: line + 1, column: 1, title: titles.join(' › ') }
})

for (const [tier, total] of [['pr', 6], ['full', 8]]) {
  test(`${tier} partitions all ${sample.length} benchmark tests across ${total} balanced shards`, () => {
    const shards = plan(sample, tier, total)
    assert.equal(shards.length, total)
    assert(shards.every(shard => shard.length))
    const ids = shards.flat().map(t => t.id)
    assert.equal(ids.length, sample.length)
    assert.equal(new Set(ids).size, ids.length)
    assert.deepEqual(ids.sort(), Object.keys(weights[tier]).sort())
    const loads = shards.map(shard => shard.reduce((ms, t) => ms + weights[tier][t.id], 0))
    assert(Math.max(...loads) - Math.min(...loads) < 1000)
    assert.deepEqual(plan(sample.toReversed(), tier, total), shards)
  })
}

test('live nested tests and renamed batches get scheduled even without measurements', () => {
  const tests = reportTests({ suites: [{
    title: 'new.spec.ts', specs: [], suites: [{
      title: 'nested', specs: ['new case', 'audits routes 1–10', 'renamed'].map((title, index) => ({
        file: 'new.spec.ts', line: index + 1, column: 4, title,
        tests: [{ projectName: 'chromium', results: [] }],
      })),
    }],
  }] })
  assert.equal(tests[0].id, 'chromium › new.spec.ts › nested › new case')
  const shards = plan(tests, 'pr', 2)
  assert.equal(testList(shards[0]), '[chromium] › new.spec.ts:2:4 › nested › audits routes 1–10\n')
  assert.deepEqual(shards[1], [tests[0], tests[2]])
  const enlarged = plan([...sample, ...tests], 'full', 8).flat()
  assert.equal(enlarged.length, sample.length + tests.length)
  for (const entry of tests) assert(enlarged.includes(entry))
})

test('sentinels lead each list, then file and source position break ties', () => {
  const tests = ['ordinary', 'pastes native page copies', 'resumes the client-core example', 'another'].map(
    (title, index) => ({ title, id: title, file: 'a.spec.ts', line: index + 1, column: 1 }))
  const [ordered] = plan(tests.toReversed(), 'pr', 1)
  assert.deepEqual(ordered.map(t => t.line), [2, 3, 1, 4])
})

test('rejects duplicate identities, empty partitions and invalid CLI arguments', () => {
  assert.throws(() => plan([sample[0], sample[0]], 'pr', 2), /Duplicate/)
  assert.throws(() => plan([], 'full', 1), /total/)
  assert.throws(() => plan(sample, 'pr', sample.length + 1), /total/)
  const args = ['--tier', 'pr', '--total', '6', '--shard', '1', '--out', 'shard.list']
  for (const [index, value] of [[1, ''], [1, 'quick'], [3, '0'], [3, 'NaN'], [5, '0'], [5, '7'], [5, '1.5']]) {
    assert.throws(() => options(args.with(index, value)), /Invalid --/)
  }
  assert.throws(() => options(args.slice(0, -2)), /Missing --out/)
})
