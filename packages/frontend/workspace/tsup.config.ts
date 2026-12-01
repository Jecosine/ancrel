import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/keyboard/index.ts', 'src/markdown/index.tsx', 'src/diff/index.tsx', 'src/transcript/index.tsx'],
  format: ['esm'],
  target: 'es2022',
  clean: true,
  splitting: false,
})
