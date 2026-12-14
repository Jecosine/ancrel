import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const eslint = new ESLint({ cwd: root })
async function rules(code, filePath = 'packages/frontend/ui/src/test.tsx') {
  const [result] = await eslint.lintText(code, { filePath })
  return result.messages.map(message => message.ruleId)
}
test('arbitrary values in JSX templates, conditional branches, clsx keys and cva variants', async () => {
  const samples = [
    'export const C = () => <b className={`flex text-[10px]`} />',
    'export const C = (on: boolean) => <b className={on ? "hover:p-[7px]" : "grid"} />',
    'import cx from "clsx"; export const c = cx(["grid", { "p-[7px]": true }])',
    'import { cva as recipe } from "class-variance-authority"; export const c = recipe("grid", { variants: { size: { sm: "p-[2px]" } } })',
    'export const c = cva("grid", { compoundVariants: [{ size: "sm", className: "text-[1em]" }] })',
    'export const c = clsx(active && "p-[7px]")',
    'export const C = () => <b className={"bg-" + "[#fff]"} />',
  ]
  for (const code of samples) assert.deepEqual(await rules(code), ['ac/no-arbitrary-value'], code)
  assert.deepEqual(await rules('export const c = cva("flex gap-ac-inset", { variants: { size: { sm: "p-ac-inset" } } })'), [])
  assert.deepEqual(await rules('export const label = "p-[7px]"; export const C = () => <b title={label} />'), [])
})
test('literal inline styles and controlled dynamic private properties', async () => {
  assert.deepEqual(await rules('export const C = () => <i style={{ marginLeft: -2, color: `red` }} />'), ['ac/no-literal-style', 'ac/no-literal-style'])
  assert.deepEqual(await rules('export const C = (w: number) => <i style={{ "--ac-private-split-left": `${w}px` } as object} />'), [])
})
test('public identifiers and member names use whole domain terms and camel-case segments', async () => {
  for (const code of [
    'export type RefluxState = boolean', 'export const RSIClient = 1', 'export interface View { dryRun: boolean }',
    'export class View { taskRun() {} }', 'const v = 1; export { v as BrandBadge }', 'export type X = { "DRY-RUN": string }',
    'export interface A { data: { rewind: boolean } }', 'interface Local { credential: string }; export type { Local }',
    'export type Mode = "task-run" | "preview"', 'export function View(proposal: string) { return proposal }',
  ]) assert.deepEqual(await rules(code), ['ac/no-domain-terms'], code)
  assert.deepEqual(await rules('export type FocusScope = { profile: string; scope: string; branded: boolean }; const Preset = 1; export { Preset as Value }'), [])
  assert.deepEqual(await rules('export interface PresetView {}', 'apps/docs/example.ts').then(ids => ids.filter(x => x === 'ac/no-domain-terms')), [])
})
test('allows navigation slots and layout presets while protecting the public API', async () => {
  assert.deepEqual(await rules(`export interface DomainBarProps { brand?: React.ReactNode }
    export type ShellLayout = 'studio' | 'workbench' | 'editorial'
    export interface WorkspaceShellProps { preset?: ShellLayout }`), [])
  for (const name of ['ruleStudio', 'rule-studio', 'ruleSet', 'ruleset', 'InfringementReport',
    'counterfeit', 'trademark', 'claimant', 'cluster', 'brandName', 'presetId']) {
    assert.deepEqual(await rules(`export type Props = { "${name}": string }`), ['ac/no-domain-terms'], name)
  }
  assert.deepEqual(await rules('export interface Props { preset: "rule-studio"; brand: Trademark }'),
    ['ac/no-domain-terms', 'ac/no-domain-terms'])
})

test('deep imports are rejected across import, re-export, dynamic import and require', async () => {
  for (const code of [
    'import "@ancrel/ui/src/text-input"', 'export * from "@ancrel/workspace/dist/index.js"',
    'export const c = import("@ancrel/ui/dist/foo")', 'export type X = import("@ancrel/ui/src/types").X',
  ]) assert.deepEqual(await rules(code), ['ac/no-deep-import'], code)
  assert.deepEqual(await rules('import "@ancrel/ui/styles.css"; export * from "@ancrel/workspace/keyboard"'), [])
})
test('ESLint exception metadata and line scoping', async () => {
  const comment = '/* ac-lint-allow ac/no-deep-import -- reason: migration owner: ui expires: '
  assert.deepEqual(await rules(comment + '0.3.0 */\nimport "@ancrel/ui/src/x"\nimport "@ancrel/ui/src/y"'), ['ac/no-deep-import'])
  assert.deepEqual(await rules(comment + '0.2.0 */\nimport "@ancrel/ui"'), ['ac/valid-exception'])
})
