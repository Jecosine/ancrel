import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/keyboard/index.ts'],
  format: ['esm'],
  target: 'es2022',
  clean: true,
  splitting: false,
})
