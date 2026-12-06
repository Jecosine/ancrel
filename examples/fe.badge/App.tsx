import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type Tone } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const documents: { name: string; format: string; visibility: string; tone: Tone }[] = [
  { name: 'Design notes', format: 'Markdown', visibility: 'Internal', tone: 'accent' },
  { name: 'Release checklist', format: 'PDF', visibility: 'Public', tone: 'success' },
  { name: 'Migration guide', format: 'MDX', visibility: 'Draft', tone: 'warning' },
]

export default function App() {
  return (
    <section aria-label="Document metadata">
      <Table aria-label="Documents">
        <TableHeader>
          <TableRow>
            <TableHead>Document</TableHead>
            <TableHead>Format</TableHead>
            <TableHead>Visibility</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {documents.map(document => (
            <TableRow key={document.name}>
              <TableHead scope="row">{document.name}</TableHead>
              <TableCell><Badge variant="outline">{document.format}</Badge></TableCell>
              <TableCell><Badge tone={document.tone}>{document.visibility}</Badge></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  )
}
