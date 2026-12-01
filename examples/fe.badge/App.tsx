import { Badge } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return (
    <section aria-label="Document metadata">
      <h2>Design notes</h2>
      <Badge tone="accent">Internal</Badge>{' '}
      <Badge variant="outline">Markdown</Badge>
    </section>
  )
}
