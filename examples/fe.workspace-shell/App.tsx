import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import './example.css'
import { WorkspaceShell } from '@ancrel/workspace'

export default function App() {
  return <section aria-label="Report workspace" className="report-workspace">
    <WorkspaceShell titleBar="Report" sidebar={<button>Contents</button>}
      inspector="Revision 2" statusBar="Ready" theme="light" density="compact">
      <h1>Overview</h1>
    </WorkspaceShell>
  </section>
}
