import Ajv from 'ajv/dist/2020.js'
import formats from 'ajv-formats'
import { describe, expect, it } from 'vitest'
import schema from '../../../../../schemas/model-provider.v1.json'
import cases from '../../../../../schemas/model-provider.fixtures.json'
import type { ProviderConfig } from './contract.js'
import { normalizeProviderEndpoint, validModelId } from './endpoint.js'

const ajv = formats(new Ajv({ strict: true, validateFormats: true })).addSchema(schema)
describe('public wire contract', () => {
  it.each(cases)('$type #$#', ({ type, value, valid }) => {
    const check = ajv.getSchema(schema.$id + '#/$defs/' + type)!
    expect(check(value), JSON.stringify(check.errors)).toBe(valid)
    if (!valid) return
    expect(JSON.parse(JSON.stringify(value))).toEqual(value)
    if (type === 'ProviderConfig' && value.baseUrl)
      expect(normalizeProviderEndpoint(value as ProviderConfig).baseUrl).toBeTruthy()
    if (type === 'ModelDescriptor') expect(validModelId(value.id!)).toBe(true)
  })
})
const base: ProviderConfig = {
  id: 'cloud',
  label: 'Cloud',
  kind: 'openai-compatible',
  mode: 'backend-proxy',
  baseUrl: 'https://host/team/v1',
  api: 'responses',
  secretState: 'unconfigured',
}
it.each(['/v1', '/models', '/responses', '/chat/completions', '/messages'])(
  'offers an explicit correction for %s',
  (leaf) => {
    expect(normalizeProviderEndpoint({ ...base, baseUrl: base.baseUrl + leaf }).correction).toBe(base.baseUrl)
  },
)
it('preserves prefixes and encodes the Gemini model once', () => {
  expect(normalizeProviderEndpoint(base).inference).toBe('POST https://host/team/v1/responses')
  expect(
    normalizeProviderEndpoint(
      { ...base, api: undefined, kind: 'gemini', baseUrl: 'https://host/v1beta' },
      'models/team/a',
    ).inference,
  ).toBe('POST https://host/v1beta/models/team%2Fa:generateContent')
  expect(
    JSON.stringify(normalizeProviderEndpoint({ ...base, baseUrl: 'https://secret@host/?secret' })),
  ).not.toContain('secret')
})
