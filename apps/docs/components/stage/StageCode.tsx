/**
 * The code panel renders two siblings: a file head and the `<pre>` itself. The `<pre>`
 * stays a direct child of `.ac-docs-example` because the published assertions read
 * `.ac-docs-example > pre code`.
 */
export function StageCode({ code, language, filename }: {
  code: string; language: string; filename: string
}) {
  return (
    <>
      <div className="ac-Stage-codeHead">
        <span className="ac-Stage-codeName">{filename}</span>
        <span className="ac-Stage-codeLang">{language}</span>
      </div>
      <pre className="ac-Stage-code" tabIndex={0}><code>{code}</code></pre>
    </>
  )
}

export type StageCodeProps = Parameters<typeof StageCode>[0]
