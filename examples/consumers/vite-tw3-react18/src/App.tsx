import { Button, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ancrel/ui'
import { ActivityRail, WorkspaceShell } from '@ancrel/workspace'

function Checks() {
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
      <Button variant="primary" className="mt-4">Review build</Button>
    </section>
  )
}

export default function App() {
  const rail = <ActivityRail aria-label="Navigation" selectedId="checks"
    items={[{ id: 'checks', label: 'Checks', icon: '✓', href: '#checks' }]} />
  return (
    <WorkspaceShell rail={rail} titleBar="Release checks">
      <div id="checks"><Checks /></div>
      <button onClick={() => document.documentElement.classList.toggle('dark')}>Toggle dark mode</button>
    </WorkspaceShell>
  )
}
