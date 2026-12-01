import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell, type TableProps } from '@ancrel/ui'

export function Sample(props: TableProps) {
  return <Table {...props} aria-label="Build durations">
    <TableHeader><TableRow><TableHead>Stage</TableHead><TableHead numeric>Seconds</TableHead></TableRow></TableHeader>
    <TableBody>{[['Compile', 18], ['Test', 32], ['Package', 7]].map(([stage, seconds]) =>
      <TableRow key={stage}><TableCell>{stage}</TableCell><TableCell numeric>{seconds}</TableCell></TableRow>)}</TableBody>
  </Table>
}
