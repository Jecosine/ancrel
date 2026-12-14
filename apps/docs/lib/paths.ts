import metadata from '../../../tooling/catalog/release.json'
export const release = process.env.NEXT_PUBLIC_ANCREL_RELEASE || process.env.ANCREL_RELEASE || metadata.release
export const basePath = '/v/' + release
export const releaseHref = (path = '') => basePath + '/' + path.replace(/^\/+/, '')
export const docHref = (slug: string) => releaseHref(slug === 'index' ? '' : 'docs/' + slug + '/')
