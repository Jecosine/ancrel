import { Check } from '@ancrel/icons'
import { MathExpr } from '@ancrel/math'
import { useState } from 'react'
import { createHttpClient, decodeSse } from '@ancrel/client-core'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'
import { Button, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ancrel/ui'
import { ActivityRail, WorkspaceShell } from '@ancrel/workspace'

function Checks() {
  const [summary, setSummary] = useState('')
  async function review() {
    const client = createHttpClient({ baseUrl: location.origin, fetch: async () => new Response('data: 24 checks passed\n\n') })
    const stream = new Response(await client.text('/checks')).body!
    for await (const frame of decodeSse(stream)) setSummary(frame.data)
  }
  return (
    <section aria-label="Release checks">
      <div className="bg-ac-panel">Release candidate</div>
      <Table caption="Package checks">
        <TableHeader><TableRow><TableHead>Check</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Build</TableCell>
            <TableCell><StatusBadge status="success" label="Passed" /></TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <MathExpr display source="x^2" />
      <UnifiedDiffBlock label="Build result" diff={'--- a/status\n+++ b/status\n@@ -1 +1 @@\n-queued\n+passed'} />
      <Button variant="primary" className="mt-4" onClick={review}>Review build</Button>
      <output>{summary}</output>
    </section>
  )
}

export default function App() {
  const rail = <ActivityRail aria-label="Navigation" selectedId="checks"
    items={[{ id: 'checks', label: 'Checks', icon: <Check />, href: '#checks' }]} />
  return (
    <WorkspaceShell preset="workbench" rail={rail} titleBar="Release checks">
      <div id="checks"><Checks /></div>
      <button onClick={() => document.documentElement.classList.toggle('dark')}>Toggle dark mode</button>
    </WorkspaceShell>
  )
}
