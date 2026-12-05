import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const write = process.argv[2] === '--write'
if (process.argv.length !== (write ? 3 : 2)) throw new Error('Usage: node scripts/api-check.mjs [--write]')
const packages = ['tokens', 'ui', 'workspace', 'client-core', 'math']
const temp = await mkdtemp(join(tmpdir(), 'ac-api-'))

// Walk conditional exports, including separate ESM/CJS declarations for the v3 preset.
function declarationEntries(target, conditions = []) {
  if (typeof target === 'string') {
    return /\.d\.(ts|mts|cts)$/.test(target) ? [{ target, conditions }] : []
  }
  return Object.entries(target).flatMap(([condition, value]) =>
    declarationEntries(value, [...conditions, condition]),
  )
}

async function declarations(dir, entry) {
  const main = resolve(dir, entry)
  const rollup = join(temp, 'surface.d.ts')
  // API Extractor currently accepts .d.ts entry points. The standalone CJS preset
  // has one export assignment and no imports, so its declaration is already flat.
  let source
  if (entry.endsWith('.d.cts')) {
    source = await readFile(main, 'utf8')
    if (ts.preProcessFile(source).importedFiles.length) throw new Error(`Unbundled CJS types in ${entry}`)
  } else {
    const config = ExtractorConfig.prepare({
      configObject: {
        projectFolder: dir,
        mainEntryPointFilePath: main,
        compiler: { tsconfigFilePath: join(dir, 'tsconfig.json') },
        apiReport: { enabled: false },
        docModel: { enabled: false },
        dtsRollup: { enabled: true, untrimmedFilePath: rollup },
        tsdocMetadata: { enabled: false },
        messages: { extractorMessageReporting: { 'ae-missing-release-tag': { logLevel: 'none' } } },
      },
      packageJsonFullPath: join(dir, 'package.json'),
      configObjectFullPath: undefined,
    })
    const result = Extractor.invoke(config, { localBuild: true, showVerboseMessages: false })
    if (!result.succeeded) throw new Error(`Could not extract public declarations from ${entry}`)
    source = await readFile(rollup, 'utf8')
  }
  const ast = ts.createSourceFile('surface.d.ts', source, ts.ScriptTarget.Latest, true)
  return ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed }).printFile(ast).trim()
}

try {
  for (const name of packages) {
    const dir = join(root, 'packages/frontend', name)
    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    const sections = [`# ${manifest.name} public API`]
    for (const [subpath, target] of Object.entries(manifest.exports).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      sections.push(`## \`${subpath}\``)
      sections.push(`\`\`\`json\n${JSON.stringify(target, null, 2)}\n\`\`\``)
      const entries = declarationEntries(target)
      if (!entries.length && !(typeof target === 'string' && /\.(css|json)$/.test(target))) {
        throw new Error(`Missing public declarations for ${manifest.name} ${subpath}`)
      }
      for (const entry of entries) {
        sections.push(
          `\`${entry.conditions.join('/')}\``,
          `\`\`\`ts\n${await declarations(dir, entry.target)}\n\`\`\``,
        )
      }
    }
    const snapshot = sections.join('\n\n') + '\n'
    const path = join(root, 'etc', `${name}.api.md`)
    if (write) await writeFile(path, snapshot)
    else if ((await readFile(path, 'utf8')) !== snapshot) {
      throw new Error(
        `Public API drift: etc/${name}.api.md. Review the declarations before regenerating with --write.`,
      )
    }
    console.log(`${manifest.name}: ${write ? 'wrote' : 'matched'} API snapshot`)
  }
} finally {
  await rm(temp, { recursive: true, force: true })
}
