import { CodeBlock, type CodeBlockProps } from '@ancrel/ui'

export function Sample(props: Pick<CodeBlockProps, 'code' | 'tone'>) {
  return <CodeBlock language="sh" {...props} />
}
