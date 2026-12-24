import { copyFile, mkdir } from 'node:fs/promises'
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { index: 'src/index.ts', 'snapshots/index': 'src/snapshots/index.ts' },
  format: ['esm'],
  target: 'es2022',
  clean: true,
  splitting: false,
  async onSuccess() {
    await mkdir('dist/schemas', { recursive: true })
    for (const name of ['snapshot-ref', 'snapshot-status', 'check-receipt', 'region-snapshot']) {
      const file = `schemas/${name}.v1.json`
      await copyFile(`../../../${file}`, `dist/${file}`)
    }
  },
})
