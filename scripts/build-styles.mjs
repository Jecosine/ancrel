import { bundle, transform } from 'lightningcss'
import { writeFile } from 'node:fs/promises'

async function build(prefix) {
  // Bundle imports once so both cascade modes always contain the same component rules.
  const { code } = bundle({ filename: prefix ? 'src/model/model.css' : 'src/styles.css' })
  const layered = transform({
    filename: 'styles.css',
    code: Buffer.from(`@layer ac.components {\n${code}\n}`),
  })
  // ac.docs is the slot an application writes its own base CSS into. It sits BELOW
  // ac.components, so a component rule always wins over host base styles no matter how
  // specific the host selector is. Unlayered host CSS still beats every layer; that
  // remains the host's deliberate escape hatch.
  await writeFile(
    'dist/' + prefix + 'styles.css',
    Buffer.concat([Buffer.from('@layer ac.reset, ac.docs, ac.components;\n'), layered.code]),
  )
  await writeFile('dist/' + prefix + 'styles.unlayered.css', code)
}

await build('')
if (process.argv.includes('--model')) await build('model/')
