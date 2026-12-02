export const release = process.env.NEXT_PUBLIC_ANCREL_RELEASE || process.env.ANCREL_RELEASE || '0.3.0'
export const basePath = '/v/' + release
export const releaseHref = (path = '') => basePath + '/' + path.replace(/^\/+/, '')
export const docHref = (slug: string) => releaseHref(slug === 'index' ? '' : 'docs/' + slug + '/')
