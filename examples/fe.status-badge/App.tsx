import { StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type Status } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const checks: { name: string; status: Status; label: string; detail: string }[] = [
  { name: 'Spelling', status: 'success', label: 'Passed', detail: '0 issues' },
  { name: 'Images', status: 'warning', label: 'Needs review', detail: '2 without alt text' },
  { name: 'Links', status: 'danger', label: 'Failed', detail: '3 broken links' },
  { name: 'Index', status: 'info', label: 'In progress', detail: '1,204 of 2,000 pages' },
  { name: 'Preview', status: 'neutral', label: 'Waiting', detail: 'Queued' },
]

export default function App() {
  return (
    <Table aria-label="Publication checks">
      <TableHeader>
        <TableRow>
          <TableHead>Check</TableHead>
          <TableHead>Result</TableHead>
          <TableHead>Detail</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {checks.map(check => (
          <TableRow key={check.name}>
            <TableHead scope="row">{check.name}</TableHead>
            <TableCell><StatusBadge status={check.status} label={check.label} /></TableCell>
            <TableCell>{check.detail}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
