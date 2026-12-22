'use client'

import type { ComponentType } from 'react'
import { BottomSheetGallery, ChipBarGallery } from './responsive'
import { controlGalleries } from './controls'
import { editorialGalleries } from './editorial'
import { batchAGalleries } from './batch-a'
import { batchBGalleries } from './batch-b'
import { batchCGalleries } from './batch-c'
import { batchDGalleries } from './batch-d'
import { batchEGalleries } from './batch-e'

export const galleries: Record<string, ComponentType> = {
  'fe.bottom-sheet': BottomSheetGallery,
  'fe.chip-bar': ChipBarGallery,
  ...controlGalleries, ...editorialGalleries, ...batchAGalleries, ...batchBGalleries, ...batchCGalleries, ...batchDGalleries, ...batchEGalleries,
}

export function Gallery({ item }: { item: string }) {
  const Component = galleries[item]
  if (!Component) throw new Error('Unknown gallery ' + item)
  return <Component />
}
