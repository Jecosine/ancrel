import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const [stage, ...args] = process.argv.slice(2)
if (!existsSync(`src/${stage}.ts`)) {
  // The workspace CI invokes every milestone's scripts starting at M0.
  console.log(`Catalog stage src/${stage}.ts is reserved for M4.`)
  if (args.includes('--release')) process.exitCode = 1
} else {
  const build = spawnSync('pnpm', ['run', 'build'], { stdio: 'inherit' })
  if (build.status !== 0) process.exit(build.status ?? 1)
  const result = spawnSync(process.execPath, [`dist/${stage}.js`, ...args], { stdio: 'inherit' })
  process.exitCode = result.status ?? 1
}
