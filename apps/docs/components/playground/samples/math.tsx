import { MathExpr, validateLatex } from '@ancrel/math'
import '@ancrel/math/styles.css'

export function Sample({ source, display }: { source: string; display: boolean }) {
  const { valid, diagnostics } = validateLatex(source, { display })
  return <div>
    <MathExpr source={source} display={display} />
    <output>{valid ? 'Valid expression' : diagnostics[0].message}</output>
  </div>
}
