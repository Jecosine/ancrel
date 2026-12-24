import { readFileSync } from 'node:fs'
import { Ajv2020 } from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

export const schemaNames = [
  'registry-item', 'registry-index', 'catalog-descriptor', 'dtcg-profile', 'backend-export',
  'cli-envelope', 'rsi-task', 'rsi-ontology', 'rsi-eval', 'rsi-release', 'rsi-evolution',
  'exploration', 'composition-lock', 'ref-bundle', 'memory-rule',
  'snapshot-ref', 'snapshot-status', 'check-receipt', 'region-snapshot',
] as const
export type SchemaName = (typeof schemaNames)[number]

/** Load the complete offline bundle before compiling any cross-file references. */
export function compileSchemas(directory = new URL('../../../schemas/', import.meta.url)) {
  const ajv = new Ajv2020({ strict: true, strictRequired: false, allErrors: true })
  addFormats(ajv)
  for (const name of schemaNames) {
    const file = new URL(`${name}.v1.json`, directory)
    ajv.addSchema(JSON.parse(readFileSync(file, 'utf8')))
  }
  const validators = new Map(schemaNames.map(name => {
    const validate = ajv.getSchema(`${name}.v1.json`)
    if (!validate) throw new Error(`Missing schema for ${name}`)
    return [name, validate] as const
  }))
  return (name: SchemaName, value: unknown, source: string = name, recordKind?: string): void => {
    const validate = recordKind ? ajv.getSchema(name + '.v1.json#/$defs/' + recordKind) : validators.get(name)
    if (!validate) throw new Error(source + ': unknown record kind ' + recordKind)
    if (!validate(value)) {
      throw new Error(`${source} violates ${name}: ${ajv.errorsText(validate.errors, { separator: '\n' })}`)
    }
  }
}

export const validateSchema = compileSchemas()
