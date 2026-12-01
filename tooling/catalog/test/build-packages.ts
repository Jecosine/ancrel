import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { root } from './data.js'

// Turbo supplies these outputs through ^build. A standalone filtered test also runs on a fresh checkout.
export default function setup() {
  const outputs = ['tokens/dist/index.js', 'ui/dist/index.d.ts', 'workspace/dist/index.d.ts', 'workspace/dist/keyboard/index.d.ts']
  if (outputs.some(path => !existsSync(join(root, 'packages/frontend', path)))) {
    execFileSync('pnpm', ['--filter', '@ancrel/workspace...', 'build'], { cwd: root, stdio: 'inherit' })
  }
}
