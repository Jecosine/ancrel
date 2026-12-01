import { WorkspaceShell } from '@ancrel/workspace'

export function Sample({ inspector }: { inspector: boolean }) {
  return <WorkspaceShell mainAs="div" titleBar="Release notes" sidebar="Contents"
    inspector={inspector ? 'Revision 2' : undefined} statusBar="Ready">
    <p>Build summary</p>
  </WorkspaceShell>
}
