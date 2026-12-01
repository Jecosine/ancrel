import { UnifiedDiffBlock, computeUnifiedDiffText } from '@ancrel/workspace/diff'

const patch = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-Draft\n+Published'

export function Sample({ localPreview }: { localPreview: boolean }) {
  const diff = localPreview ? computeUnifiedDiffText('Draft', 'Working copy') : patch
  return <UnifiedDiffBlock diff={diff} label={localPreview ? 'Local preview' : 'Published patch'} />
}
