import { RegionOverlay, type RegionMark } from '@ancrel/ui'

export function Sample({ label, draft, showWindow }: { label: string; draft: boolean; showWindow: boolean }) {
  const marks: RegionMark[] = [
    { type: 'bbox', rect: { x: 44, y: 38, w: 80, h: 64 }, draft },
    { type: 'callout', anchor: { x: 44, y: 38 }, label },
  ]
  if (showWindow) marks.unshift({ type: 'inset-zoom', window: { x: 20, y: 14, w: 128, h: 112 } })
  return <svg width="168" height="140" viewBox="0 0 168 140" role="img" aria-label={`区域 ${label}，${draft ? '草稿' : '已确认'}`}>
    <RegionOverlay marks={marks} clip={{ x: 0, y: 0, w: 168, h: 140 }} />
  </svg>
}
