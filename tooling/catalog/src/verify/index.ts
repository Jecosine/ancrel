import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { assemble } from '../assemble.js'
import { releaseVersion } from '../publish/files.js'
import { checks } from './checks.js'
import { determinism } from './determinism.js'
import { drift } from './drift.js'
import { repoRoot, siteRoot } from './serve.js'

const { values } = parseArgs({ options: { 'full-clean': { type: 'boolean' } } })
// The M0 docs exporter only writes HTML. Assemble a new publication once, leaving the
// existing site intact for integrity checks when the release inputs have not changed.
const version = releaseVersion()
const manifest = join(siteRoot, 'v', version, 'release.json')
const published = await readFile(join(repoRoot, '.release', version, 'release.json'))
if (!existsSync(manifest) || !published.equals(await readFile(manifest))) await assemble(repoRoot)
await checks()
console.log('Release HTTP integrity checks passed')
await drift()
console.log('Example, token and rendered Props drift checks passed')
await determinism(values['full-clean'])
