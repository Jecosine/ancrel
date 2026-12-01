const paths = {
  Docs: 'M3 4h6c1 0 2 .6 3 1.5C13 4.6 14 4 15 4h6v14h-6c-1 0-2 .5-3 1.5-1-1-2-1.5-3-1.5H3z M12 6v13',
  Catalog: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Tokens: 'm12 2 9 5-9 5-9-5z M3 12l9 5 9-5 M3 17l9 5 9-5',
  Playground: 'M5 3v18l15-9z',
  Showcase: 'M3 4h18v16H3z M3 9h18 M9 9v11',
  Search: 'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  Theme: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18z M12 3v18',
  Density: 'M3 5h18 M3 10h18 M3 15h18 M3 20h18',
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="ac-docs-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"><path d={paths[name]} /></svg>
}
