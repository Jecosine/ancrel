import { ResizableSplit } from '@ancrel/workspace'

export function Sample({ rightPane }: { rightPane: boolean }) {
  return <ResizableSplit left={<span>Files</span>} right={rightPane ? <span>Notes</span> : undefined}
    leftConfig={{ defaultWidth: 100, minWidth: 48, maxWidth: 180 }}
    rightConfig={{ defaultWidth: 96, minWidth: 48, maxWidth: 140 }} minCenterWidth={80}>
    <span>Overview</span>
  </ResizableSplit>
}
