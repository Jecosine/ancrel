import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/internal/index.ts', 'src/index.ts'],
  format: ['esm'],
  target: 'es2022',
  clean: true,
  splitting: true,
})
