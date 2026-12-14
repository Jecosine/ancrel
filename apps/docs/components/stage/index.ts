'use client'

/**
 * The stage is a client boundary: its frame reads the local theme and density, and a
 * server component that imports this barrel gets client references instead of an
 * evaluation of the hooks below.
 */
export { ShowcaseStage, Stage, type ShowcaseStageProps, type StageProps } from './Stage'
export { StageCanvas, type StageAlign, type StageCanvasKind, type StageLayout, type StageMinHeight } from './StageCanvas'
export { StageCode, type StageCodeProps } from './StageCode'
export { StageToolbar, type StagePlaygroundLink } from './StageToolbar'
export { StageProvider, useStage, type StageContextValue } from './StageContext'
export { ComponentGallery, GalleryCell, type ComponentGalleryProps, type GalleryCellProps } from './StageGallery'
export { StateRow, type StateRowProps } from './StageMatrix'
export { ShowcaseSection, type ShowcaseSectionProps } from './StageComposition'
export { useStageSettings, type StageDensity, type StageSettings, type StageTheme, type StageViewport } from './useStageSettings'
