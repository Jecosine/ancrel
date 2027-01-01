import { createIcon } from './create-icon.js'

export { createIcon } from './create-icon.js'
export type { IconComponent, IconNode, IconProps } from './create-icon.js'
export { Eye } from './eye.js'

// ── P0 Core Icons (30) ───────────────────────────────────────────────────────

export const X = /*#__PURE__*/ createIcon('X', [
  ['path', { d: 'M4 4l8 8M12 4l-8 8' }],
])

export const Minus = /*#__PURE__*/ createIcon('Minus', [
  ['path', { d: 'M3.5 8h9' }],
])

export const Plus = /*#__PURE__*/ createIcon('Plus', [
  ['path', { d: 'M8 3.5v9M3.5 8h9' }],
])

export const Maximize2 = /*#__PURE__*/ createIcon('Maximize2', [
  ['path', { d: 'M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5l-4.25 4.25M2.5 13.5l4.25-4.25' }],
])

export const Scan = /*#__PURE__*/ createIcon('Scan', [
  ['path', { d: 'M2.5 5.5v-2a1 1 0 0 1 1-1h2M10.5 2.5h2a1 1 0 0 1 1 1v2M13.5 10.5v2a1 1 0 0 1-1 1h-2M5.5 13.5h-2a1 1 0 0 1-1-1v-2' }],
])

export const ZoomIn = /*#__PURE__*/ createIcon('ZoomIn', [
  ['circle', { cx: 7, cy: 7, r: 4.5 }],
  ['path', { d: 'M10.5 10.5l3 3M7 5v4M5 7h4' }],
])

export const ZoomOut = /*#__PURE__*/ createIcon('ZoomOut', [
  ['circle', { cx: 7, cy: 7, r: 4.5 }],
  ['path', { d: 'M10.5 10.5l3 3M5 7h4' }],
])

export const RotateCcw = /*#__PURE__*/ createIcon('RotateCcw', [
  ['path', { d: 'M2.5 8a5.5 5.5 0 1 0 1.6-3.9' }],
  ['path', { d: 'M2.5 2.5v3.2h3.2' }],
])

export const RefreshCw = /*#__PURE__*/ createIcon('RefreshCw', [
  ['path', { d: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9' }],
  ['path', { d: 'M13.5 2.5v3.2h-3.2' }],
])

export const Check = /*#__PURE__*/ createIcon('Check', [
  ['path', { d: 'M3 8.5l3.2 3.2L13 4.5' }],
])

export const AlertTriangle = /*#__PURE__*/ createIcon('AlertTriangle', [
  ['path', { d: 'M8 2.5L2.4 12.6a1 1 0 0 0 .9 1.4h9.4a1 1 0 0 0 .9-1.4L8 2.5Z' }],
  ['path', { d: 'M8 6.5v3' }],
  ['circle', { cx: 8, cy: 11.75, r: 0.65, fill: 'currentColor', stroke: 'none' }],
])

export const AlertCircle = /*#__PURE__*/ createIcon('AlertCircle', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
  ['path', { d: 'M8 5.25v3.25' }],
  ['circle', { cx: 8, cy: 10.9, r: 0.65, fill: 'currentColor', stroke: 'none' }],
])

export const XCircle = /*#__PURE__*/ createIcon('XCircle', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
  ['path', { d: 'M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5' }],
])

export const Info = /*#__PURE__*/ createIcon('Info', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
  ['path', { d: 'M8 7.5v3.25' }],
  ['circle', { cx: 8, cy: 5.2, r: 0.65, fill: 'currentColor', stroke: 'none' }],
])

export const ChevronRight = /*#__PURE__*/ createIcon('ChevronRight', [
  ['path', { d: 'M6.25 4.25L10 8l-3.75 3.75' }],
])

export const ChevronLeft = /*#__PURE__*/ createIcon('ChevronLeft', [
  ['path', { d: 'M9.75 4.25L6 8l3.75 3.75' }],
])

export const ChevronDown = /*#__PURE__*/ createIcon('ChevronDown', [
  ['path', { d: 'M4.25 6.25L8 10l3.75-3.75' }],
])

export const ChevronUp = /*#__PURE__*/ createIcon('ChevronUp', [
  ['path', { d: 'M4.25 9.75L8 6l3.75 3.75' }],
])

export const ArrowRight = /*#__PURE__*/ createIcon('ArrowRight', [
  ['path', { d: 'M3 8h10M9 4l4 4-4 4' }],
])

export const ArrowLeft = /*#__PURE__*/ createIcon('ArrowLeft', [
  ['path', { d: 'M13 8H3M7 4L3 8l4 4' }],
])

export const ArrowUp = /*#__PURE__*/ createIcon('ArrowUp', [
  ['path', { d: 'M8 13V3M4 7l4-4 4 4' }],
])

export const ArrowDown = /*#__PURE__*/ createIcon('ArrowDown', [
  ['path', { d: 'M8 3v10M4 9l4 4 4-4' }],
])

export const ArrowUpRight = /*#__PURE__*/ createIcon('ArrowUpRight', [
  ['path', { d: 'M5 11L11 5M6 5h5v5' }],
])

export const Search = /*#__PURE__*/ createIcon('Search', [
  ['circle', { cx: 7, cy: 7, r: 4.5 }],
  ['path', { d: 'M10.5 10.5l3 3' }],
])

export const Filter = /*#__PURE__*/ createIcon('Filter', [
  ['path', { d: 'M2.5 3.5h11L9.5 8.5v4l-3-1.5V8.5L2.5 3.5Z' }],
])

export const Copy = /*#__PURE__*/ createIcon('Copy', [
  ['rect', { x: 5.5, y: 5.5, width: 7.5, height: 7.5, rx: 1.25 }],
  ['path', { d: 'M3 10.5V4.25A1.25 1.25 0 0 1 4.25 3H10.5' }],
])

export const Pencil = /*#__PURE__*/ createIcon('Pencil', [
  ['path', { d: 'M10.6 3.1a1.5 1.5 0 0 1 2.3 2.3L6 12.3l-3.2.9.9-3.2 6.9-6.9Z' }],
  ['path', { d: 'M9.4 4.3l2.3 2.3' }],
])

export const Trash2 = /*#__PURE__*/ createIcon('Trash2', [
  ['path', { d: 'M2.75 4.25h10.5M5.75 4.25V3a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75v1.25M4 4.25l.7 8.4a1.1 1.1 0 0 0 1.1 1h4.4a1.1 1.1 0 0 0 1.1-1l.7-8.4' }],
  ['path', { d: 'M6.75 7.25v3.5M9.25 7.25v3.5' }],
])

export const MoreHorizontal = /*#__PURE__*/ createIcon('MoreHorizontal', [
  ['circle', { cx: 3.5, cy: 8, r: 1.05, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 8, cy: 8, r: 1.05, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 12.5, cy: 8, r: 1.05, fill: 'currentColor', stroke: 'none' }],
])

export const PanelLeft = /*#__PURE__*/ createIcon('PanelLeft', [
  ['rect', { x: 2.5, y: 3, width: 11, height: 10, rx: 1.5 }],
  ['path', { d: 'M6 3v10' }],
])

// ── P1 Workbench Icons (42; Eye imported from ./eye.js above) ───────────────

export const Sun = /*#__PURE__*/ createIcon('Sun', [
  ['circle', { cx: 8, cy: 8, r: 2.75 }],
  ['path', { d: 'M8 2.25v1.1M8 12.65v1.1M2.25 8h1.1M12.65 8h1.1M3.9 3.9l.8.8M11.3 11.3l.8.8M12.1 3.9l-.8.8M4.7 11.3l-.8.8' }],
])

export const Moon = /*#__PURE__*/ createIcon('Moon', [
  ['path', { d: 'M12.75 9.6A5.25 5.25 0 0 1 6.4 3.25 5.25 5.25 0 1 0 12.75 9.6Z' }],
])

export const Contrast = /*#__PURE__*/ createIcon('Contrast', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
  ['path', { d: 'M8 2.5a5.5 5.5 0 0 1 0 11Z', fill: 'currentColor', stroke: 'none' }],
])

export const Rows3 = /*#__PURE__*/ createIcon('Rows3', [
  ['path', { d: 'M2.75 4.25h10.5M2.75 8h10.5M2.75 11.75h10.5' }],
])

export const SlidersHorizontal = /*#__PURE__*/ createIcon('SlidersHorizontal', [
  ['path', { d: 'M2.5 5h4.5M10 5h3.5M2.5 11h3.5M9 11h4.5' }],
  ['circle', { cx: 8.5, cy: 5, r: 1.5 }],
  ['circle', { cx: 7.5, cy: 11, r: 1.5 }],
])

export const Settings = /*#__PURE__*/ createIcon('Settings', [
  ['circle', { cx: 8, cy: 8, r: 2.1 }],
  ['path', { d: 'M6.95 2.4h2.1l.32 1.38c.36.1.7.24 1 .42l1.2-.74 1.48 1.48-.74 1.2c.18.3.32.64.42 1L14.1 7.45v1.1l-1.37.32c-.1.36-.24.7-.42 1l.74 1.2-1.48 1.48-1.2-.74c-.3.18-.64.32-1 .42l-.32 1.37h-2.1l-.32-1.37a4 4 0 0 1-1-.42l-1.2.74-1.48-1.48.74-1.2a4 4 0 0 1-.42-1L1.9 8.55v-1.1l1.37-.32c.1-.36.24-.7.42-1l-.74-1.2 1.48-1.48 1.2.74c.3-.18.64-.32 1-.42L6.95 2.4Z', strokeWidth: 1.35 }],
])

export const LayoutGrid = /*#__PURE__*/ createIcon('LayoutGrid', [
  ['rect', { x: 2.5, y: 2.5, width: 4.5, height: 4.5, rx: 1 }],
  ['rect', { x: 9, y: 2.5, width: 4.5, height: 4.5, rx: 1 }],
  ['rect', { x: 2.5, y: 9, width: 4.5, height: 4.5, rx: 1 }],
  ['rect', { x: 9, y: 9, width: 4.5, height: 4.5, rx: 1 }],
])

export const Layers = /*#__PURE__*/ createIcon('Layers', [
  ['path', { d: 'M8 2.5L2.5 5.5 8 8.5l5.5-3L8 2.5Z' }],
  ['path', { d: 'M2.5 8.25L8 11.25l5.5-3' }],
  ['path', { d: 'M2.5 11L8 14l5.5-3' }],
])

export const Archive = /*#__PURE__*/ createIcon('Archive', [
  ['rect', { x: 2.25, y: 3, width: 11.5, height: 2.75, rx: 0.8 }],
  ['path', { d: 'M3.25 5.75v6.25a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V5.75M6.5 8.5h3' }],
])

export const BookOpen = /*#__PURE__*/ createIcon('BookOpen', [
  ['path', { d: 'M8 4.25C6.75 3.25 4.75 3 2.5 3.25v9.25C4.75 12.25 6.75 12.5 8 13.5c1.25-1 3.25-1.25 5.5-1V3.25C11.25 3 9.25 3.25 8 4.25ZM8 4.25v9.25' }],
])

export const Library = /*#__PURE__*/ createIcon('Library', [
  ['path', { d: 'M3 13V3.25M6 13V3.25M9 13V4.5M11.6 4.2l1.65 8.6M2.25 13h11.5' }],
])

export const FileText = /*#__PURE__*/ createIcon('FileText', [
  ['path', { d: 'M9.25 2.5H4.25a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V6L9.25 2.5Z' }],
  ['path', { d: 'M9 2.5V6h3.5M5.5 8.75h5M5.5 11.25h3.5' }],
])

export const Image = /*#__PURE__*/ createIcon('Image', [
  ['rect', { x: 2.5, y: 3, width: 11, height: 10, rx: 1.25 }],
  ['circle', { cx: 6, cy: 6.25, r: 1 }],
  ['path', { d: 'M13.5 10.75L10.6 7.85a.8.8 0 0 0-1.15 0L5.5 11.8' }],
])

export const Quote = /*#__PURE__*/ createIcon('Quote', [
  ['path', { d: 'M3.25 8.25h2.5a.75.75 0 0 1 .75.75v2.25a.75.75 0 0 1-.75.75h-1.75a.75.75 0 0 1-.75-.75V7.5c0-1.8 1-3 2.5-3.5M9.5 8.25H12a.75.75 0 0 1 .75.75v2.25a.75.75 0 0 1-.75.75h-1.75a.75.75 0 0 1-.75-.75V7.5c0-1.8 1-3 2.5-3.5' }],
])

export const Bookmark = /*#__PURE__*/ createIcon('Bookmark', [
  ['path', { d: 'M4.25 3a.75.75 0 0 1 .75-.75h6a.75.75 0 0 1 .75.75v10.5L8 11l-3.75 2.5V3Z' }],
])

export const Pin = /*#__PURE__*/ createIcon('Pin', [
  ['path', { d: 'M9.6 2.6l3.8 3.8-1.4.85-2.1 2.65.15 2.15-2.25-2.25-3.95 3.7 3.7-3.95-2.25-2.25 2.15.15 2.65-2.1.5-2.75Z' }],
])

export const PinFilled = /*#__PURE__*/ createIcon('PinFilled', [
  ['path', { d: 'M9.6 2.6l3.8 3.8-1.4.85-2.1 2.65.15 2.15-2.25-2.25-2.1-2.1 2.15.15 2.65-2.1.5-2.75Z', fill: 'currentColor', stroke: 'currentColor', strokeWidth: 0.9 }],
  ['path', { d: 'M6.7 9.3l-3.3 3.3' }],
])

export const GitFork = /*#__PURE__*/ createIcon('GitFork', [
  ['circle', { cx: 4.5, cy: 4, r: 1.5 }],
  ['circle', { cx: 11.5, cy: 4, r: 1.5 }],
  ['circle', { cx: 8, cy: 12, r: 1.5 }],
  ['path', { d: 'M4.5 5.5v1a1.5 1.5 0 0 0 1.5 1.5h4a1.5 1.5 0 0 0 1.5-1.5v-1M8 8v2.5' }],
])

export const ArrowLeftRight = /*#__PURE__*/ createIcon('ArrowLeftRight', [
  ['path', { d: 'M3 5.5h10M10.25 3l2.75 2.5-2.75 2.5M13 10.5H3M5.75 8L3 10.5 5.75 13' }],
])

export const CornerDownRight = /*#__PURE__*/ createIcon('CornerDownRight', [
  ['path', { d: 'M3.5 3.5v4a2 2 0 0 0 2 2h7M9.75 6.75l2.75 2.75-2.75 2.75' }],
])

export const Columns2 = /*#__PURE__*/ createIcon('Columns2', [
  ['rect', { x: 2.5, y: 3, width: 11, height: 10, rx: 1.5 }],
  ['path', { d: 'M8 3v10' }],
])

export const EyeOff = /*#__PURE__*/ createIcon('EyeOff', [
  ['path', { d: 'M2.5 2.5l11 11M6.65 4.05A6 6 0 0 1 8 3.85C11.7 3.85 14 8 14 8a10 10 0 0 1-1.95 2.55M10.1 11.75A5.7 5.7 0 0 1 8 12.15C4.3 12.15 2 8 2 8a10 10 0 0 1 2.25-2.85M6.8 6.8a1.75 1.75 0 0 0 2.4 2.4' }],
])

export const Link2 = /*#__PURE__*/ createIcon('Link2', [
  ['path', { d: 'M6.5 10.5H5a2.5 2.5 0 0 1 0-5h1.5M9.5 5.5H11a2.5 2.5 0 0 1 0 5H9.5M5.75 8h4.5' }],
])

export const Unlink2 = /*#__PURE__*/ createIcon('Unlink2', [
  ['path', { d: 'M6 10.5H4.8a2.3 2.3 0 0 1 0-4.6H6M10 5.9h1.2a2.3 2.3 0 0 1 0 4.6H10M3 3l10 10' }],
])

export const ListChecks = /*#__PURE__*/ createIcon('ListChecks', [
  ['path', { d: 'M2.5 4.75l1.1 1.1 2-2.1M8 4.75h5.5M2.5 8.75l1.1 1.1 2-2.1M8 8.75h5.5M8 12.25h5.5' }],
  ['circle', { cx: 3.75, cy: 12.25, r: 0.85, fill: 'currentColor', stroke: 'none' }],
])

export const Clock = /*#__PURE__*/ createIcon('Clock', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
  ['path', { d: 'M8 4.75V8l2.25 1.5' }],
])

export const Table = /*#__PURE__*/ createIcon('Table', [
  ['rect', { x: 2.5, y: 3, width: 11, height: 10, rx: 1.25 }],
  ['path', { d: 'M2.5 6.5h11M2.5 9.75h11M6.25 6.5V13' }],
])

export const Code = /*#__PURE__*/ createIcon('Code', [
  ['path', { d: 'M5.5 5L2.5 8l3 3M10.5 5l3 3-3 3M9.1 3.5L6.9 12.5' }],
])

export const Download = /*#__PURE__*/ createIcon('Download', [
  ['path', { d: 'M8 2.5v7.5M5 7l3 3 3-3M2.75 11.25v1.25a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1v-1.25' }],
])

export const Upload = /*#__PURE__*/ createIcon('Upload', [
  ['path', { d: 'M8 10V2.5M5 5.5l3-3 3 3M2.75 11.25v1.25a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1v-1.25' }],
])

export const Flag = /*#__PURE__*/ createIcon('Flag', [
  ['path', { d: 'M3.5 13.5V2.75h7.25l-1.5 3.1 1.5 3.1H3.5' }],
])

export const Lock = /*#__PURE__*/ createIcon('Lock', [
  ['rect', { x: 3.25, y: 7, width: 9.5, height: 6.25, rx: 1.25 }],
  ['path', { d: 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2' }],
])

export const LogOut = /*#__PURE__*/ createIcon('LogOut', [
  ['path', { d: 'M6.25 13.25h-2.5a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1h2.5M10.5 10.75L13.25 8 10.5 5.25M6.25 8h7' }],
])

export const Sparkles = /*#__PURE__*/ createIcon('Sparkles', [
  ['path', { d: 'M9.1 2.6l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z' }],
  ['path', { d: 'M4 10.2l.4 1.2 1.2.4-1.2.4L4 13.4l-.4-1.2-1.2-.4 1.2-.4L4 10.2Z', strokeWidth: 1.2 }],
])

export const SquareDashed = /*#__PURE__*/ createIcon('SquareDashed', [
  ['path', { d: 'M2.75 5V3.75a1 1 0 0 1 1-1H5M11 2.75h1.25a1 1 0 0 1 1 1V5M13.25 11v1.25a1 1 0 0 1-1 1H11M5 13.25H3.75a1 1 0 0 1-1-1V11M7.25 2.75h1.5M7.25 13.25h1.5M2.75 7.25v1.5M13.25 7.25v1.5' }],
])

export const GripVertical = /*#__PURE__*/ createIcon('GripVertical', [
  ['circle', { cx: 5.75, cy: 3.75, r: 1, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 10.25, cy: 3.75, r: 1, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 5.75, cy: 8, r: 1, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 10.25, cy: 8, r: 1, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 5.75, cy: 12.25, r: 1, fill: 'currentColor', stroke: 'none' }],
  ['circle', { cx: 10.25, cy: 12.25, r: 1, fill: 'currentColor', stroke: 'none' }],
])

export const ArrowUpDown = /*#__PURE__*/ createIcon('ArrowUpDown', [
  ['path', { d: 'M5.25 3v10M2.75 5.5L5.25 3l2.5 2.5M10.75 13V3M8.25 10.5l2.5 2.5 2.5-2.5' }],
])

export const LoaderCircle = /*#__PURE__*/ createIcon('LoaderCircle', [
  ['path', { d: 'M8 2.5a5.5 5.5 0 1 1-4.95 3.1' }],
])

export const Circle = /*#__PURE__*/ createIcon('Circle', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
])

export const CircleDot = /*#__PURE__*/ createIcon('CircleDot', [
  ['circle', { cx: 8, cy: 8, r: 5.5 }],
  ['circle', { cx: 8, cy: 8, r: 1.8, fill: 'currentColor', stroke: 'none' }],
])

export const Slash = /*#__PURE__*/ createIcon('Slash', [
  ['path', { d: 'M12.25 3.75l-8.5 8.5' }],
])
