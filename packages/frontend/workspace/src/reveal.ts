// Adjust only this scrollport. scrollIntoView would also scroll its ancestors.
export function revealCurrent(container: HTMLElement) {
  const item = container.querySelector<HTMLElement>('[aria-current]')
  if (!item || item.closest('details:not([open])')) return
  const bounds = container.getBoundingClientRect()
  const { top, bottom } = item.getBoundingClientRect()
  if (top < bounds.top) container.scrollTop += top - bounds.top
  else if (bottom > bounds.bottom) container.scrollTop += bottom - bounds.bottom
}
