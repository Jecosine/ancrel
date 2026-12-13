import { DocsLayout } from '@/components/shell/DocsLayout'
import { Visualizer } from '@/components/tokens/Visualizer'
import { Specimens } from '@/components/tokens/Specimens'
import { contexts, tokenRows } from '@/components/tokens/token-data'
import { getContrastReport } from '@/lib/release'
import { releaseHref } from '@/lib/paths'
import './tokens.css'

export const metadata = { title: 'Token visualizer' }
export default function Page() {
  const rows = tokenRows()
  const report = getContrastReport()
  return <DocsLayout section="Tokens" inspector={<><dl><dt>Public tokens</dt><dd>{rows.length}</dd>
    <dt>Release contrast checks</dt><dd>{report.passed} passed · {report.failures.length} failed</dd></dl>
    <a href={releaseHref('tokens.json')}>DTCG snapshot</a></>}>
    <article className="ac-docs-prose ac-token-page"><h1>Token visualizer</h1>
      <p>Inspect a design role across themes and densities, then trace its use in released components.</p>
      <Visualizer rows={rows} contexts={contexts} pairs={report.pairs} />
      <Specimens rulers={rows.filter(row => row.family === 'space' || row.path === 'sys.size.row')}
        motions={rows.filter(row => row.type === 'duration')} />
      <details className="ac-docs-disclosure">
        <summary className="ac-docs-disclosure-summary">
          <svg className="ac-docs-disclosure-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M6.25 4.25L10 8L6.25 11.75" />
          </svg>
          <span>All public tokens</span>
        </summary>
        <div className="ac-docs-disclosure-body"><div className="ac-docs-table-scroll"><table aria-label="Public token inventory">
          <thead><tr><th>Token</th>{contexts.map(c => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.path}><th scope="row"><code>{row.path}</code></th>
            {contexts.map(c => <td key={c}><code>{row.values[c]}</code></td>)}</tr>)}</tbody>
        </table></div></div>
      </details>
    </article></DocsLayout>
}
