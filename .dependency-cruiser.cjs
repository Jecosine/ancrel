const frontend = '^packages/frontend/'
const ui = '(?:^packages/frontend/|(?:^|/)@ancrel/)(?:ui|workspace)(?:/|$)'
const client = '(?:^packages/frontend/|(?:^|/)@ancrel/)client-core(?:/|$)'
function forbid(name, from, to) {
  return { name, severity: 'error', from: { path: from }, to: { path: to } }
}

module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    forbid('no-docs-reverse', '^(packages|tooling)/', '(?:^|/)(?:apps/docs|examples)(?:/|$)|(?:^|/)@ancrel/docs(?:/|$)'),
    forbid('no-workspace-model-import', '^packages/frontend/workspace/src/(?!model/)', '(?:^packages/frontend/workspace/src/|(?:^|/)@ancrel/workspace/)model(?:/|$)'),
    forbid('no-ui-client-core', ui, client),
    forbid('no-ui-client-core', client, ui),
    forbid('no-fe-be-cross', frontend, '^packages/backend/'),
    forbid('no-fe-be-cross', '^packages/backend/', frontend + '|(?:^|/)@ancrel/(tokens|ui|workspace|client-core|icons|flow|math)(?:/|$)'),
    {
      name: 'no-tokens-runtime',
      severity: 'error',
      from: { path: frontend + 'tokens/src/.*[.](?:[cm]?ts|tsx)$' },
      to: { pathNot: frontend + 'tokens/src/', preCompilationOnly: false },
    },
    {
      name: 'no-tokens-runtime',
      severity: 'error',
      from: { path: frontend + 'tokens/src/.*[.](?:[cm]?js|jsx)$' },
      to: { pathNot: frontend + 'tokens/src/' },
    },
    forbid('no-source-repo-path', '.', '/Users/|rule-studio|rule_studio_|jws/'),
  ],
  options: {
    doNotFollow: { path: '(^|/)(dist|node_modules)/|/Users/|rule-studio|rule_studio_|jws/' },
    exclude: { path: '^tooling/lint/fixtures/negative/|(^|/)([.]next|[.]turbo|coverage|out)/' },
    tsPreCompilationDeps: 'specify',
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'default'] },
    tsConfig: { fileName: 'tsconfig.base.json' },
  },
}
