import * as React from 'react'
import { Button } from '../button/index.js'

export interface ClipboardOptions {
  onCopyError?(error: unknown): void
  resetMs?: number
}

export function useClipboard({ onCopyError, resetMs = 2000 }: ClipboardOptions = {}) {
  const [status, setStatus] = React.useState<'idle' | 'copying' | 'copied' | 'error'>('idle')
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const generation = React.useRef(0)
  React.useEffect(() => () => {
    generation.current++
    clearTimeout(timer.current)
  }, [])
  async function copy(text: string) {
    const attempt = ++generation.current
    clearTimeout(timer.current)
    setStatus('copying')
    try {
      await navigator.clipboard.writeText(text)
      if (attempt === generation.current) setStatus('copied')
      return true
    } catch (error) {
      if (attempt === generation.current) {
        setStatus('error')
        onCopyError?.(error)
      }
      return false
    } finally {
      if (attempt === generation.current) timer.current = setTimeout(() => setStatus('idle'), resetMs)
    }
  }
  return { status, copy }
}

export interface CopyButtonProps extends ClipboardOptions {
  text: string
  copyLabel?: string
  copiedLabel?: string
  errorLabel?: string
}

export const CopyButton = React.forwardRef<HTMLButtonElement, CopyButtonProps>(function CopyButton(
  { text, copyLabel = 'Copy', copiedLabel = 'Copied', errorLabel = 'Copy failed', ...options }, ref,
) {
  const { status, copy } = useClipboard(options)
  const message = status === 'error' ? errorLabel : status === 'copied' ? copiedLabel : ''
  return <Button ref={ref} size="sm" variant="ghost" aria-live="polite" aria-atomic="true"
    aria-busy={status === 'copying'} onClick={() => { if (status !== 'copying') void copy(text) }}>
    {message || copyLabel}
  </Button>
})

export interface CodeBlockProps extends ClipboardOptions {
  code: string
  filename?: string
  language?: string
  tone?: 'surface' | 'contrast'
  actions?: React.ReactNode
  copyLabel?: string
  copiedLabel?: string
  errorLabel?: string
  children?: React.ReactNode
}

export const CodeBlock = React.forwardRef<HTMLDivElement, CodeBlockProps>(function CodeBlock(
  { code, filename, language, tone = 'surface', actions, children, ...copy }, ref,
) {
  return <div ref={ref} className="ac-CodeBlock" data-ac="CodeBlock" data-tone={tone}
    data-theme={tone === 'contrast' ? 'dark' : undefined}>
    <div className="ac-CodeBlock-header">
      <span className="ac-CodeBlock-name">{filename}</span>
      {language && <span>{language}</span>}
      {actions}
      <CopyButton text={code} {...copy} />
    </div>
    <div className="ac-CodeBlock-source" tabIndex={0}>
      {children ?? <pre className="ac-CodeBlock-pre"><code>{code}</code></pre>}
    </div>
  </div>
})
