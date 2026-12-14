'use client'

import { useState } from 'react'
import { Checkbox } from '@ancrel/ui'
import { UnifiedDiffBlock, computeClientFileDiffs } from '@ancrel/workspace/diff'
import '@ancrel/ui/styles.css'

// The reviewed patch comes from the server. The local preview is a bounded approximation
// of the same edit, shown while the author is still typing.
const serverDiff = [
  '--- a/notes.txt',
  '+++ b/notes.txt',
  '@@ -1,4 +1,4 @@',
  ' Title',
  '-First edition',
  '+Second edition',
  ' Author',
  '@@ -8,3 +8,4 @@',
  ' Appendix',
  '+Errata sheet',
  ' Index',
].join('\n')

const files = computeClientFileDiffs(
  { 'notes.txt': 'Title\nFirst edition\n', 'summary.txt': 'Pages: 12\n' },
  { 'notes.txt': 'Title\nWorking draft\n', 'summary.txt': 'Pages: 14\n' },
)

export default function App() {
  const [local, setLocal] = useState(false)
  return <>
    <Checkbox checked={local} onCheckedChange={next => setLocal(next)} label="Show local preview" />
    {local
      ? <UnifiedDiffBlock label="Local preview" files={files} narrowMode="files" diff={files.map(file => file.diff).join('\n')} />
      : <UnifiedDiffBlock plain label="Server diff" diff={serverDiff} />}
  </>
}
