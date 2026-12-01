import * as React from 'react'
import type { SimpleMarkdownProps } from './types.js'

export type * from './types.js'

export const SimpleMarkdown = React.forwardRef<HTMLDivElement, SimpleMarkdownProps>(function SimpleMarkdown(_props, _ref) {
  return null
})

/** Returns null for a disallowed URL. */
export function sanitizeHref(href: string): string | null
export function sanitizeHref() {
  return null
}
