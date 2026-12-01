import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import ancrel from './tooling/lint/eslint/index.js'

export default tseslint.config(
  { ignores: ['**/dist/**', '**/out/**', '**/.next/**', '**/.turbo/**', '.release/**', '**/coverage/**', 'tooling/lint/fixtures/negative/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser }, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { ac: ancrel },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'ac/no-arbitrary-value': 'error',
      'ac/no-literal-style': 'error',
      'ac/no-domain-terms': 'error',
      'ac/no-deep-import': 'error',
      'ac/valid-exception': 'error',
    },
  },
  {
    files: ['packages/frontend/tokens/src/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
    rules: { 'no-restricted-globals': ['error', {
      globals: ['window', 'document', 'localStorage', 'sessionStorage'], checkGlobalObject: true,
    }] },
  },
)
