/** All geometry uses the containing SVG's user coordinate system. */
export interface RegionPoint {
  x: number
  y: number
}

export interface RegionRect extends RegionPoint {
  w: number
  h: number
}

export type RegionMark =
  | { type: 'bbox'; rect: RegionRect }
  | { type: 'inset-zoom'; window: RegionRect }
  | { type: 'callout'; anchor: RegionPoint; label: string }
  | { type: 'pair-link'; from: RegionPoint; to: RegionPoint }

export interface RegionOverlayProps {
  /** Paint order, back to front. Use short plain-text labels. */
  marks: readonly RegionMark[]
  /** Clip the drawing without mutating its geometry. */
  clip: RegionRect
}
