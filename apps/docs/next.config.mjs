import { createMDX } from 'fumadocs-mdx/next'

const release = process.env.ANCREL_RELEASE || '0.3.0'

const withMDX = createMDX({ outDir: 'dist/.source' })

export default withMDX({
  output: 'export',
  // Module names stay stable across independent builds of the same snapshot.
  experimental: { turbopackModuleIds: 'named' },
  generateBuildId: () => release,
  basePath: '/v/' + release,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_ANCREL_RELEASE: release },
})
