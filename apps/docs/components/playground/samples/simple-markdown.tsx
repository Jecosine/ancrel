import { SimpleMarkdown } from '@ancrel/workspace/markdown'

export function Sample({ source }: { source: string }) {
  return <SimpleMarkdown source={source} />
}
