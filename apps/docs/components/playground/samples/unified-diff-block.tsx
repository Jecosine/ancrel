import { UnifiedDiffBlock, computeUnifiedDiffText, type UnifiedDiffBlockProps } from '@ancrel/workspace/diff'

const patch = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-Draft\n+Published'

export function Sample({ localPreview, narrowMode }: { localPreview: boolean } & Pick<UnifiedDiffBlockProps, 'narrowMode'>) {
  const diff = localPreview ? computeUnifiedDiffText('Draft', 'Working copy') : patch
  return <UnifiedDiffBlock narrowMode={narrowMode} diff={diff} label={localPreview ? 'Local preview' : 'Published patch'} />
}
