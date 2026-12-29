import { aliases, archivedVersions } from './aliases.ts'

interface Fetcher {
  fetch(request: Request): Promise<Response>
}

interface ReleasePages {
  release: string
  nav: { slug: string; raw: string }[]
}

type Site = {
  models: Map<string, { prefix: string; pages: Map<string, string> }>
  mime?: Record<string, string>
}

const sites = new WeakMap<Fetcher, Site>()

// Commas and semicolons inside quoted media parameters are data, not delimiters.
export function prefersMarkdown(accept: string): boolean {
  const scores = {
    'text/html': { specificity: 0, q: 0 },
    'text/markdown': { specificity: 0, q: 0 },
  }
  for (const [range] of accept.matchAll(/(?:[^",]|"(?:\\.|[^"\\])*")+/g)) {
    const [type, ...params] = (range.match(/(?:[^";]|"(?:\\.|[^"\\])*")+/g) ?? []).map(s => s.trim().toLowerCase())
    let quality: number | undefined
    let charset = false
    let matches = true
    for (const param of params.filter(Boolean)) {
      const weight = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(param)
      if (weight && quality === undefined) quality = Number(weight[1])
      else if (!charset && /^charset=(?:utf-8|"utf-8")$/.test(param)) charset = true
      else matches = false
    }
    if (!matches) continue
    const q = quality ?? 1
    const wildcardRank = type === 'text/*' ? 2 : type === '*/*' ? 1 : 0
    for (const [representation, score] of Object.entries(scores)) {
      const rank = type === representation ? 3 : wildcardRank
      if (!rank) continue
      // Within the same type/subtype rank, a matching charset is more specific.
      const specificity = 2 * rank + Number(charset)
      if (specificity > score.specificity || (specificity === score.specificity && q > score.q)) {
        score.specificity = specificity
        score.q = q
      }
    }
  }
  const html = scores['text/html']
  const markdown = scores['text/markdown']
  return markdown.q > 0 && (markdown.q > html.q ||
    (markdown.q === html.q && markdown.specificity > html.specificity))
}

async function getModel(assets: Fetcher, site: Site, origin: string, prefix: string) {
  const cached = site.models.get(prefix)
  if (cached) return cached
  const response = await assets.fetch(new Request(origin + prefix + '/model.json'))
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error('Could not read release model')
  const { release, nav }: ReleasePages = await response.json()
  const model = { prefix: '/v/' + release, pages: new Map(
    nav.map(page => [page.slug === 'index' ? '/' : '/docs/' + page.slug + '/', page.raw]),
  ) }
  site.models.set(prefix, model)
  site.models.set(model.prefix, model)
  return model
}

async function mimeTypes(assets: Fetcher, site: Site, origin: string) {
  if (!site.mime) {
    const response = await assets.fetch(new Request(origin + '/mime.json'))
    if (!response.ok) throw new Error('Could not read release MIME types')
    site.mime = await response.json() as Record<string, string>
  }
  return site.mime
}

function safePath(href: string) {
  try {
    // Inspect the supplied path before any further URL normalization.
    const path = decodeURIComponent(href.replace(/^[a-z]+:\/\/[^/?#]*/i, '').split(/[?#]/, 1)[0])
    if (path.includes('\\') || path.includes('\0') || path.split('/').includes('..')) return undefined
    return path || '/'
  } catch {
    return undefined
  }
}

export default {
  async fetch(request: Request, { ASSETS }: { ASSETS: Fetcher }): Promise<Response> {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    }
    const path = safePath(request.url)
    if (!path) return new Response(null, { status: 404 })
    const { origin, pathname, search } = new URL(request.url)
    // The frozen template READMEs link to a report outside their packaged files.
    const report = '/research/experiments/prompt-studio-l2-blind-test.md'
    if (pathname === '/v/0.4.3' + report || pathname === '/v/0.4.4' + report) {
      return new Response(null, { status: 302, headers: {
        Location: 'https://github.com/Jecosine/ancrel/blob/v' + pathname.slice(3),
        'Cache-Control': 'public, max-age=300',
      } })
    }
    const site: Site = sites.get(ASSETS) ?? { models: new Map() }
    sites.set(ASSETS, site)

    const prefix = /^\/v\/[a-z0-9][a-z0-9.+_-]*(?=\/|$)/i.exec(path)?.[0] ?? ''
    const version = prefix.slice(3)
    if (archivedVersions.has(version)) {
      return new Response(null, { status: 302, headers: {
        Location: 'https://github.com/Jecosine/ancrel/releases/tag/v' + version,
        'Cache-Control': 'public, max-age=300',
      } })
    }
    const local = path.slice(prefix.length).replace(/\/index\.html$/, '/').replace(/\/?$/, '/')
    const model = local === '/' || local.startsWith('/docs/') ? await getModel(ASSETS, site, origin, prefix) : undefined
    const canonical = local === '/docs/' ? '/' : local.replace(/^\/docs\/components\//, '/docs/frontend/')
    const raw = model?.pages.get(canonical)
    const rawPath = raw && prefix + '/' + raw
    const markdown = rawPath && prefersMarkdown(request.headers.get('Accept') ?? '')
    const resource = path === '/releases.json' ? '/api/v1/catalog/releases.json'
      : rawPath ? (markdown ? rawPath : prefix + local) : path
    const target = aliases.get(resource) ?? resource
    const assetRequest = target === path ? request : new Request(origin + target + search, request)
    const response = await ASSETS.fetch(assetRequest)
    if (response.status >= 400) return response

    const headers = new Headers(response.headers)
    let key = resource.endsWith('/') ? '.html' : (/\.[^/.]+$/.exec(resource)?.[0] ?? '')
    if (/^(?:\/v\/[^/]+)?\/schemas\/[^/]+\.json$/.test(resource)) key = 'schemas/*.json'
    const types = await mimeTypes(ASSETS, site, origin)
    if (types[key]) headers.set('Content-Type', types[key])
    const mediaType = headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
    // Snapshot digests prevent replacement at assembly. Keep navigable
    // documents and discovery data refreshable even at versioned URLs.
    const document = mediaType === 'text/html' || mediaType === 'text/markdown' ||
      mediaType === 'application/json' || mediaType?.endsWith('+json')
    headers.set('Cache-Control', prefix && !document ? 'public, max-age=31536000, immutable' : 'public, max-age=300')
    headers.set('X-Content-Type-Options', 'nosniff')
    if (rawPath && model) {
      const vary = (headers.get('Vary') ?? '').toLowerCase().split(',').map(token => token.trim())
      if (!vary.includes('accept') && !vary.includes('*')) headers.append('Vary', 'Accept')
      if (markdown) {
        headers.set('X-Ancrel-Served-As', 'markdown')
        headers.set('Link', '<' + model.prefix + local + '>; rel="canonical"')
      } else {
        headers.set('Link', '<' + rawPath + '>; rel="alternate"; type="text/markdown"')
      }
    }
    return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers })
  },
}
