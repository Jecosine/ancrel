import { observeViewport } from '@ancrel/ui/internal'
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
    const view = shell.ownerDocument.defaultView!
    const { schedule, disconnect } = observeViewport(shell, ({ layoutHeight, offsetTop }) => {
      const rect = shell.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const bottom = Math.max(0, layoutHeight - bar.getBoundingClientRect().top)
      const top = Math.max(0, rect.top - offsetTop)
      const height = sheet.getBoundingClientRect().height
      return () => {
        sheet.style.setProperty('--ac-private-sheet-top', top + 'px')
        sheet.style.left = rect.left + 'px'
        sheet.style.width = rect.width + 'px'
        sheet.style.setProperty('--ac-private-sheet-dock', bottom + 'px')
        shell.style.setProperty('--ac-private-shell-cover', height + 'px')
      }
    })
    const observer = view.ResizeObserver && new view.ResizeObserver(schedule)
    for (const node of [shell, sheet, bar]) observer?.observe(node)
    view.addEventListener('scroll', schedule, true)
    return () => {
      disconnect()
      observer?.disconnect()
      view.removeEventListener('scroll', schedule, true)
      shell.style.removeProperty('--ac-private-shell-cover')
      sheet.style.removeProperty('--ac-private-sheet-dock')
      sheet.style.removeProperty('--ac-private-sheet-top')
      sheet.style.removeProperty('left')
      sheet.style.removeProperty('width')
    }
  }, [sheet, root, enabled])
  return { dock, setSheet }
}
