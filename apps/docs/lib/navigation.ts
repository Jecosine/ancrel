import { cache } from 'react'
import { loader } from 'fumadocs-core/source'
import { getItem, getReleaseModel, itemName } from './release'
import { getDocument } from './source'
import { releaseHref } from './paths'

export const getNavigation = cache(() => loader({
  baseUrl: releaseHref('docs'),
  source: {
    files: getReleaseModel().nav.filter(page => page.slug !== 'index').map(page => ({
      type: 'page' as const,
      path: page.slug + '.mdx',
      data: { title: page.itemId ? itemName(getItem(page.itemId)) : getDocument(page).title },
    })),
  },
}).pageTree)
