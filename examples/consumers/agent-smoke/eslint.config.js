import ancrel from '@ancrel/eslint-plugin'
import parser from '@typescript-eslint/parser'

export default [{
  files: ['src/**/*.{ts,tsx}'],
  languageOptions: { parser },
  plugins: { ac: ancrel },
  rules: {
    'ac/no-arbitrary-value': 'error',
    'ac/no-literal-style': 'error',
    'ac/no-deep-import': 'error',
  },
}]
