module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-fe-be-cross', severity: 'error', from: { path: '^packages/frontend/' }, to: { path: '^packages/backend/' } },
    { name: 'no-be-fe-cross', severity: 'error', from: { path: '^packages/backend/' }, to: { path: '^packages/frontend/' } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|node_modules)/' },
    tsConfig: { fileName: 'tsconfig.base.json' },
  },
}
