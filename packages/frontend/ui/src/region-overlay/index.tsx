import { useId } from 'react'
import type { RegionMark, RegionOverlayProps, RegionRect } from './types.js'

function rectangle({ x, y, w, h }: RegionRect) {
  return <rect x={x} y={y} width={w} height={h} />
}

function draw(mark: RegionMark) {
  if (mark.type === 'callout') {
    const { x, y } = mark.anchor
    return <>
      <circle className="ac-RegionOverlayBadge" cx={x} cy={y} r={13} />
      <text className="ac-RegionOverlayLabel" x={x} y={y} textAnchor="middle" dy="0.35em">{mark.label}</text>
    </>
  }
  const shape = mark.type === 'pair-link'
    ? <line x1={mark.from.x} y1={mark.from.y} x2={mark.to.x} y2={mark.to.y} />
    : rectangle(mark.type === 'bbox' ? mark.rect : mark.window)

  // Contrast edge keeps both strokes and gaps legible over mixed image tones.
  return <>
    <g className="ac-RegionOverlayEdge">{shape}</g>
    {shape}
  </>
}

export function RegionOverlay({ marks, clip }: RegionOverlayProps) {
  const clipId = 'ac-region-' + useId()
  return <g className="ac-RegionOverlay" data-ac="RegionOverlay" pointerEvents="none" aria-hidden="true">
    <defs>
      <clipPath id={clipId} clipPathUnits="userSpaceOnUse">{rectangle(clip)}</clipPath>
    </defs>
    <g clipPath={`url(#${clipId})`}>
      {marks.map((mark, index) => (
        <g key={index} data-mark={mark.type} data-draft={'draft' in mark && mark.draft ? true : undefined}>
          {draw(mark)}
        </g>
      ))}
    </g>
  </g>
}
