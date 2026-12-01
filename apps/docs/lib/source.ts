import { documents, expectations } from 'collections'
import { getItem, itemName, type NavPage } from './release'

const pages = new Map(documents.map(doc => ['content/' + doc.info.path, doc]))
const examples = new Map(expectations.map(doc => ['examples/' + doc.info.path, doc.body]))

export function getDocument(page: NavPage) {
  const doc = pages.get(page.source)
  if (!doc) throw new Error('Missing compiled document: ' + page.source)
  const item = page.itemId ? getItem(page.itemId) : undefined
  return {
    ...doc,
    title: doc.title ?? (item ? itemName(item) : page.slug),
    description: doc.description ?? item?.summary,
  }
}

export function getExpectedBehavior(path: string) {
  const body = examples.get(path)
  if (!body) throw new Error('Missing compiled expected behavior: ' + path)
  return body
}
