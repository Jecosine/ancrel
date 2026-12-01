const release = process.env.ANCREL_RELEASE || '0.1.0'

export default {
  output: 'export',
  basePath: '/v/' + release,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_ANCREL_RELEASE: release },
}
