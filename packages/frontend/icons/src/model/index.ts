import { createIcon } from '../create-icon.js'

export { Eye } from '../eye.js'
export type { IconComponent, IconNode, IconProps } from '../create-icon.js'

// ── Model Capability Icons (7 + reused Eye for vision) ──────────────────────

export const Star = /*#__PURE__*/ createIcon('Star', [
  ['path', { d: 'M8 2.3l1.72 3.5 3.86.56-2.79 2.72.66 3.84L8 11.1l-3.45 1.82.66-3.84-2.79-2.72 3.86-.56L8 2.3Z' }],
])

export const StarFilled = /*#__PURE__*/ createIcon('StarFilled', [
  ['path', { d: 'M8 2.3l1.72 3.5 3.86.56-2.79 2.72.66 3.84L8 11.1l-3.45 1.82.66-3.84-2.79-2.72 3.86-.56L8 2.3Z', fill: 'currentColor', stroke: 'currentColor', strokeWidth: 0.9 }],
])

export const Zap = /*#__PURE__*/ createIcon('Zap', [
  ['path', { d: 'M8.8 2.2L3.8 9h3.9l-.5 4.8L12.2 7H8.3l.5-4.8Z' }],
])

export const Wrench = /*#__PURE__*/ createIcon('Wrench', [
  ['path', { d: 'M9.6 2.8a3.1 3.1 0 0 0-2.85 4.2L2.8 10.95 5.05 13.2 9 9.25a3.1 3.1 0 0 0 4.2-2.85l-1.9 1.9-1.85-.55-.55-1.85 1.9-1.9a3.1 3.1 0 0 0-1.2-1.2Z' }],
])

export const Brain = /*#__PURE__*/ createIcon('Brain', [
  ['path', { d: 'M8 3.2v9.6' }],
  ['path', { d: 'M8 3.6a2.35 2.35 0 0 0-4.25 1.35A2.55 2.55 0 0 0 2.5 7.2c0 .9.45 1.7 1.15 2.15-.1.3-.15.6-.15.95a2.5 2.5 0 0 0 4.5 1.5' }],
  ['path', { d: 'M8 3.6a2.35 2.35 0 0 1 4.25 1.35A2.55 2.55 0 0 1 13.5 7.2c0 .9-.45 1.7-1.15 2.15.1.3.15.6.15.95a2.5 2.5 0 0 1-4.5 1.5' }],
])

export const Braces = /*#__PURE__*/ createIcon('Braces', [
  ['path', { d: 'M5.75 3.25C4.5 3.25 4.25 4 4.25 5.2v1.2c0 .9-.35 1.35-1.25 1.6.9.25 1.25.7 1.25 1.6v1.2c0 1.2.25 1.95 1.5 1.95' }],
  ['path', { d: 'M10.25 3.25c1.25 0 1.5.75 1.5 1.95v1.2c0 .9.35 1.35 1.25 1.6-.9.25-1.25.7-1.25 1.6v1.2c0 1.2-.25 1.95-1.5 1.95' }],
])

export const Network = /*#__PURE__*/ createIcon('Network', [
  ['circle', { cx: 4, cy: 4.25, r: 1.4 }],
  ['circle', { cx: 12.25, cy: 5.25, r: 1.4 }],
  ['circle', { cx: 6.25, cy: 12, r: 1.4 }],
  ['path', { d: 'M5.4 4.4l5.45.65M4.55 5.55l1.15 5.15M11.2 6.25L7.3 10.95' }],
])
