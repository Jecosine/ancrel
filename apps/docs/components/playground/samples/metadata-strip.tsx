import { MetadataStrip, type MetadataStripProps } from '@ancrel/workspace'

export function Sample({ variant }: Pick<MetadataStripProps, 'variant'>) {
  return <MetadataStrip variant={variant} items={[
    { id: 'package', label: 'Package', value: '@ancrel/ui' },
    { id: 'status', label: 'Status', value: 'Stable', tone: 'success' },
  ]} importSnippet="import { Button } from '@ancrel/ui'" />
}
