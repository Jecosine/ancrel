import { fileURLToPath } from 'node:url'
import config from '../../../stylelint.config.js'

export default {
  ...config,
  plugins: [fileURLToPath(new URL('../stylelint/index.js', import.meta.url))],
  rules: {
    ...config.rules,
    'ac/known-token': [true, { allowlistPath: fileURLToPath(new URL('./allowlist.fixture.json', import.meta.url)) }],
  },
}
