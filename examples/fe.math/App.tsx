'use client'

import { useState } from 'react'
import '@ancrel/math/styles.css'
import '@ancrel/ui/styles.css'
import { Button } from '@ancrel/ui'
import { MathExpr, validateLatex } from '@ancrel/math'
import { SimpleMarkdownWithMath } from '@ancrel/workspace/markdown/math'

export default function App() {
  const [streaming, setStreaming] = useState(true)
  const integral = String.raw`\int_0^1 x^2\,dx`
  const fraction = streaming ? '\\frac{1}' : '\\frac{1}{3}'
  const validation = validateLatex(fraction)

  return <section aria-label="Integral">
    <p>Integrate <MathExpr source="x^2" /> over the unit interval.</p>
    <MathExpr source={integral} display ariaLabel="Integral of x squared from zero to one" />
    <SimpleMarkdownWithMath source={'Result: $' + fraction + '$'} streaming={streaming}
      renderMath={(tex, { display }) => <MathExpr source={tex} display={display} />} />
    <output>{validation.valid ? 'Valid expression' : 'Waiting for denominator'}</output>
    <Button onClick={() => setStreaming(!streaming)}>
      {streaming ? 'Finish expression' : 'Replay stream'}
    </Button>
  </section>
}
