const selector = [
  'a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea',
  '[tabindex]', '[contenteditable="true"]', 'summary', 'audio[controls]', 'video[controls]',
].join(',')

export function tabStops(root: HTMLElement) {
  const stops = Array.from(root.querySelectorAll<HTMLElement>(selector))
    .filter(node => {
      if (node.tabIndex < 0 || node.matches(':disabled') || node.closest('[hidden],[inert]')) return false
      for (let ancestor: HTMLElement | null = node; ancestor; ancestor = ancestor.parentElement) {
        if (ancestor.matches('details:not([open])') && ancestor !== node &&
            !ancestor.querySelector(':scope > summary')?.contains(node)) return false
        const style = ancestor.ownerDocument.defaultView?.getComputedStyle(ancestor)
        if (style?.display === 'none' || style?.visibility === 'hidden') return false
      }
      return true
    })
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity))
  // A named radio group contributes a single stop to sequential keyboard navigation.
  const groups = new Map<HTMLFormElement | null, Map<string, HTMLElement>>()
  for (const node of stops) {
    if (!(node instanceof HTMLInputElement) || node.type !== 'radio' || !node.name) continue
    const form = groups.get(node.form) ?? new Map<string, HTMLElement>()
    if (node.checked || !form.has(node.name)) form.set(node.name, node)
    groups.set(node.form, form)
  }
  return stops.filter(node => !(node instanceof HTMLInputElement) || node.type !== 'radio' ||
    !node.name || groups.get(node.form)?.get(node.name) === node)
}
