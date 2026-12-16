import * as React from 'react'

type Glyph = { children: React.ReactNode }
function Svg({ children }: Glyph) {
  return (
    <svg className="ac-ModelIcon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"
      strokeLinejoin="round" focusable="false" aria-hidden="true">
      {children}
    </svg>
  )
}
export const Chevron = () => <Svg><path d="m4 6 4 4 4-4" /></Svg>
export const Search = () => <Svg><circle cx="7" cy="7" r="4.25" /><path d="m10.25 10.25 3 3" /></Svg>
export const Refresh = () => <Svg><path d="M13 8a5 5 0 1 1-1.6-3.7" /><path d="M13 2.5v3h-3" /></Svg>
export const Check = () => <Svg><path d="m3.5 8.5 3 3 6-7" /></Svg>
export const Star = ({ filled }: { filled?: boolean }) => (
  <svg className="ac-ModelIcon" viewBox="0 0 16 16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3"
    strokeLinejoin="round" focusable="false" aria-hidden="true">
    <path d="m8 2 1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6Z" />
  </svg>
)
export const capabilityGlyphs = {
  reasoning: <><path d="M6 3.5C4 3.5 3 5 3 6.5c0 1 .4 1.7 1 2.2-.3 1.6.6 3 2.2 3H8V3.5Z" /><path d="M8 3.5c2 0 3 1.5 3 3 0 1-.4 1.7-1 2.2.3 1.6-.6 3-2.2 3H8" /></>,
  tools: <path d="M9.5 3a3 3 0 0 0-2.7 4.1L3 10.9 5.1 13l3.8-3.8A3 3 0 0 0 13 6.5l-1.8 1.8-1.7-.5-.5-1.7L11 4.3A3 3 0 0 0 9.5 3Z" />,
  vision: <><path d="M1.8 8S4 4 8 4s6.2 4 6.2 4-2.2 4-6.2 4-6.2-4-6.2-4Z" /><circle cx="8" cy="8" r="1.7" /></>,
  streaming: <path d="M8.8 2 4 9h3.5L7.2 14 12 7H8.5Z" />,
  jsonOutput: <><path d="M6 3.5C4.7 3.5 4.5 4.3 4.5 5.5S4.5 7.4 3.3 8c1.2.6 1.2 1.3 1.2 2.5s.2 2 1.5 2" /><path d="M10 3.5c1.3 0 1.5.8 1.5 2s0 1.9 1.2 2.5c-1.2.6-1.2 1.3-1.2 2.5s-.2 2-1.5 2" /></>,
  embedding: <><circle cx="4" cy="4" r="1.3" /><circle cx="12" cy="5" r="1.3" /><circle cx="6" cy="12" r="1.3" /><path d="m5 5 5.8.2M4.6 5.3l1 5.4M11.2 6.2 7 11" /></>,
}
export const CapabilityIcon = ({ kind }: { kind: keyof typeof capabilityGlyphs }) => <Svg>{capabilityGlyphs[kind]}</Svg>
