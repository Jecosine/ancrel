import type { KeyboardEvent } from 'react'

/**
 * Radio-group arrow-key model shared by SegmentedControl and ChoiceGroup. Returns the index to move to,
 * or `undefined` when the key is not a navigation key. Movement wraps and skips disabled items, because
 * `items` only contains the enabled radios.
 */
export function rovingTarget(event: Pick<KeyboardEvent, 'key'>, index: number, count: number): number | undefined {
  if (count < 1) return undefined
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowUp': return (index - 1 + count) % count
    case 'ArrowRight':
    case 'ArrowDown': return (index + 1) % count
    case 'Home': return 0
    case 'End': return count - 1
    default: return undefined
  }
}

export function enabledRadios(group: HTMLElement | null): HTMLButtonElement[] {
  return group ? Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > [role="radio"]:enabled')) : []
}
