import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/model/index.ts', 'src/showcase/index.tsx', 'src/index.ts', 'src/keyboard/index.ts', 'src/markdown/index.tsx', 'src/markdown/math/index.tsx', 'src/diff/index.tsx', 'src/transcript/index.tsx'],
  format: ['esm'],
  target: 'es2022',
  clean: true,
  splitting: false,
  // Each subpath ships only the grammar it uses, including Markdown without extensions.
  treeshake: true,
})
