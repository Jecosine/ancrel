import { Grid, Stack, Surface } from '@ancrel/ui'
import type { ReactNode } from 'react'

export interface ComponentGalleryProps {
  children: ReactNode
  /** `auto` fills the row with as many cells as fit; a number caps the columns. */
  columns?: 'auto' | 1 | 2 | 3 | 4
  className?: string
}

/**
 * A responsive grid of specimens. Cells share one baseline and one gap, so a page of
 * variants reads as a matrix instead of a pile of differently sized boxes.
 */
export function ComponentGallery({ children, columns = 'auto', className }: ComponentGalleryProps) {
  return <Grid columns={columns} className={['ac-Stage-gallery', className].filter(Boolean).join(' ')}>
    {children}
  </Grid>
}

export interface GalleryCellProps {
  children: ReactNode
  /** The axis reading, e.g. `variant=primary`. */
  label?: ReactNode
  /** A second line under the label, e.g. a constraint or a note. */
  hint?: ReactNode
  className?: string
}

export function GalleryCell({ children, label, hint, className }: GalleryCellProps) {
  return <Surface radius="md" className={['ac-Stage-cell', className].filter(Boolean).join(' ')}>
    <figure>
      <Grid columns={1} gap="none" className="ac-Stage-cellBody">{children}</Grid>
      {(label != null || hint != null) && <figcaption className="ac-Stage-cellCaption">
        <Stack as="span" gap="hair">
          {label != null && <span className="ac-Stage-cellLabel">{label}</span>}
          {hint != null && <span className="ac-Stage-cellHint">{hint}</span>}
        </Stack>
      </figcaption>}
    </figure>
  </Surface>
}
