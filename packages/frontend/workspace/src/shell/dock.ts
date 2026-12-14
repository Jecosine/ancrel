import * as React from 'react'

// The comparison sheet lives in a portal. Keep it above the actual bottom
// chrome and leave enough scroll range to read the last line of the main pane.
export function useSheetDock(root: React.RefObject<HTMLDivElement | null>, enabled: boolean) {
  const [sheet, setSheet] = React.useState<HTMLDivElement | null>(null)
  const dock = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const shell = root.current
    const bar = dock.current
    if (!enabled || !shell || !sheet || !bar) return
    const measure = () => {
      const rect = shell.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const bottom = Math.max(0, window.innerHeight - bar.getBoundingClientRect().top)
      const top = Math.max(0, rect.top - (window.visualViewport?.offsetTop ?? 0))
      sheet.style.setProperty('--ac-private-sheet-top', top + 'px')
      sheet.style.left = rect.left + 'px'
      sheet.style.width = rect.width + 'px'
      sheet.style.setProperty('--ac-private-sheet-dock', bottom + 'px')
      shell.style.setProperty('--ac-private-shell-cover', sheet.getBoundingClientRect().height + 'px')
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    for (const node of [shell, sheet, bar]) observer?.observe(node)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      shell.style.removeProperty('--ac-private-shell-cover')
      sheet.style.removeProperty('--ac-private-sheet-dock')
      sheet.style.removeProperty('--ac-private-sheet-top')
      sheet.style.removeProperty('left')
      sheet.style.removeProperty('width')
    }
  }, [sheet, root, enabled])
  return { dock, setSheet }
}
