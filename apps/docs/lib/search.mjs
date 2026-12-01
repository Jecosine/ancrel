import { create, load, search } from '@orama/orama'
import { createTokenizer } from '@orama/tokenizers/mandarin'

export function createSearchIndex() {
  return create({
    schema: { title: 'string', terms: 'string', text: 'string', url: 'string' },
    components: { tokenizer: createTokenizer() },
  })
}

export async function openSearchIndex(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Search index unavailable')
  const db = createSearchIndex()
  load(db, await response.json())
  return (query) => search(db, {
    term: query.trim().toLowerCase(),
    properties: ['terms', 'text'],
    boost: { terms: 12 },
    limit: 12,
  }).hits.map(({ document }) => ({ title: String(document.title), url: String(document.url) }))
}
