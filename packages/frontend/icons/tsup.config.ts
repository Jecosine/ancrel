import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'model/index': 'src/model/index.ts',
  },
  format: ['esm'],
  target: 'es2022',
  clean: true,
  splitting: true,
  treeshake: true,
})
