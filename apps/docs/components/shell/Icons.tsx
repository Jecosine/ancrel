import { BookOpen, Columns2, Contrast, Layers, LayoutGrid, Rows3, Search } from '@ancrel/icons'

function PlaygroundIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4.5 3.25 12.25 8 4.5 12.75V3.25Z" />
    </svg>
  )
}

const icons = {
  Docs: BookOpen,
  Catalog: LayoutGrid,
  Tokens: Layers,
  Playground: PlaygroundIcon,
  Showcase: Columns2,
  Search,
  Theme: Contrast,
  Density: Rows3,
}

export function Icon({ name }: { name: keyof typeof icons }) {
  const Component = icons[name]
  return <Component className="ac-docs-icon" />
}
