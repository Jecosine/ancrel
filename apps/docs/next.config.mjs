import { resolve } from 'node:path'
import { resolveReleaseVersion } from '../../tooling/catalog/release.mjs'
import { createMDX } from 'fumadocs-mdx/next'

const release = resolveReleaseVersion()

const withMDX = createMDX({ outDir: 'dist/.source' })

export default withMDX({
  output: 'export',
  // Module names stay stable across independent builds of the same snapshot.
  turbopack: { root: resolve(import.meta.dirname, '../..') },
  experimental: { turbopackModuleIds: 'named' },
  generateBuildId: () => release,
  basePath: '/v/' + release,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_ANCREL_RELEASE: release },
})
