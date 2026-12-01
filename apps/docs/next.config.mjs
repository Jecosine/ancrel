export default {
  output: 'export',
  basePath: process.env.ANCREL_RELEASE ? `/v/${process.env.ANCREL_RELEASE}` : '',
}
