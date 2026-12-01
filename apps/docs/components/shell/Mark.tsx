export function Mark({ small = false }: { small?: boolean }) {
  return <svg className="ac-docs-mark" viewBox={small ? '0 0 16 16' : '0 0 24 24'} fill="currentColor" aria-hidden="true">
    <path d={small ? 'M7 2H5L1 14H4L7 6V2ZM9 2H11L15 14H12L9 6V2ZM7 10H9V14H7V10Z'
      : 'M11 3H8L3 21H7L11 9V3ZM13 3H16L21 21H17L13 9V3ZM10 15H14V21H10V15Z'} />
  </svg>
}
