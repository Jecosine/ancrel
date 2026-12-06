import { Button } from '@ancrel/ui'
import { WorkspaceShell } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

export default function App() {
  return <section aria-label="Report workspace" className="report-workspace">
    <WorkspaceShell titleBar="Report" sidebar={<Button variant="ghost" size="sm">Contents</Button>}
      inspector="Revision 2" statusBar="Ready" theme="light" density="compact">
      <h1>Overview</h1>
    </WorkspaceShell>
  </section>
}
