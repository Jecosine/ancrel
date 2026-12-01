import { bundle, transform } from 'lightningcss'
import { writeFile } from 'node:fs/promises'

// Bundle imports once so both cascade modes always contain the same component rules.
const { code } = bundle({ filename: 'src/styles.css' })
const layered = transform({
  filename: 'styles.css',
  code: Buffer.from(`@layer ac.components {\n${code}\n}`),
})
await writeFile(
  'dist/styles.css',
  Buffer.concat([Buffer.from('@layer ac.reset, ac.components;\n'), layered.code]),
)
await writeFile('dist/styles.unlayered.css', code)
