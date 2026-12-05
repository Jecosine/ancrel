import { useMemo, type MouseEvent } from 'react'
import { diagnostic, typeset } from './latex.js'
import { mathNodes } from './nodes.js'
import type { MathExprProps } from './types.js'

function symbolAt(target: EventTarget | null, root: HTMLSpanElement) {
  const element = target instanceof Element ? target.closest('[data-ac-symbol]') : null
  return element && root.contains(element) ? element : null
}

export function MathExpr({ source, display = false, strict = false, macros, fallback = 'raw',
  ariaLabel, onSymbolInteract, bare = false, className }: MathExprProps) {
  const result = useMemo(() => {
    try { return { nodes: mathNodes(typeset(source, { display, strict, macros })) } }
    catch (error) { return { error: diagnostic(error).message } }
  }, [source, display, strict, macros])

  function interact(event: MouseEvent<HTMLSpanElement>, kind: 'hover' | 'leave' | 'select') {
    const symbol = symbolAt(event.target, event.currentTarget)
    if (!symbol || (kind !== 'select' && symbol === symbolAt(event.relatedTarget, event.currentTarget))) return
    onSymbolInteract?.({ symbol: symbol.getAttribute('data-ac-symbol')!, kind })
  }
  const events = onSymbolInteract ? {
    onMouseOver: (event: MouseEvent<HTMLSpanElement>) => interact(event, 'hover'),
    onMouseOut: (event: MouseEvent<HTMLSpanElement>) => interact(event, 'leave'),
    onClick: (event: MouseEvent<HTMLSpanElement>) => interact(event, 'select'),
  } : undefined

  return <span className={className ? 'ac-Math ' + className : 'ac-Math'} data-ac="MathExpr"
    data-display={display ? 'block' : 'inline'} data-bare={bare || undefined}
    role={ariaLabel ? 'math' : undefined} aria-label={ariaLabel}
    tabIndex={display ? 0 : undefined} {...events}>
    {result.nodes ?? (fallback === 'raw' ? <code className="ac-Math-raw">{source}</code>
      : fallback === 'error' ? <span className="ac-Math-error" role="status">{result.error}</span> : fallback)}
  </span>
}
