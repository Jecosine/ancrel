import { MathExpr, validateLatex } from '@ancrel/math'
import { SimpleMarkdownWithMath } from '@ancrel/workspace/markdown/math'
import '@ancrel/math/styles.css'

export function Sample({ source, display, markdown }: { source: string; display: boolean; markdown: boolean }) {
  const { valid, diagnostics } = validateLatex(source, { display })
  return <div>
    {markdown ? <SimpleMarkdownWithMath source={display ? `$$\n${source}\n$$` : `$${source}$`}
      renderMath={(latex, options) => <MathExpr source={latex} display={options.display} />} />
      : <MathExpr source={source} display={display} />}
    <output>{valid ? 'Valid expression' : diagnostics[0].message}</output>
  </div>
}
