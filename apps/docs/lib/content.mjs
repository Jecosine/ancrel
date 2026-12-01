import { parse } from 'yaml'

/** Read the authored Markdown for the static search index. */
export function readContent(text) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  const metadata = frontmatter ? parse(frontmatter[1]) : {}
  const body = text.slice(frontmatter?.[0].length ?? 0)
  return {
    title: String(metadata.title ?? /^# (.+)$/m.exec(body)?.[1] ?? ''),
    description: String(metadata.description ?? ''),
    status: String(metadata.status ?? ''),
    body,
  }
}
