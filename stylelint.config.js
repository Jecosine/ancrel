export default {
  plugins: ['./tooling/lint/stylelint/index.js'],
  rules: {
    'ac/no-raw-color': true,
    'ac/no-raw-dimension': true,
    'ac/known-token': true,
    'ac/no-global-selectors': true,
    'ac/valid-exception': true,
    'block-no-empty': true,
    'color-no-invalid-hex': true,
    'declaration-block-no-duplicate-properties': true,
  },
}
