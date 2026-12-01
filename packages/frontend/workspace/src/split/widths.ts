export function clampWidth(value: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, value)))
}

export function computeEffectiveWidths(input: {
  container: number
  minCenter: number
  left?: { requested: number; min: number; max: number }
  right?: { requested: number; min: number; max: number }
}): {
  left?: number
  right?: number
  center: number
  leftBounds?: { min: number; max: number }
  rightBounds?: { min: number; max: number }
} {
  const { container, minCenter, left, right } = input
  let l = left ? clampWidth(left.requested, left.min, left.max) : 0
  let r = right ? clampWidth(right.requested, right.min, right.max) : 0
  const budget = Math.max(0, container - minCenter)

  if (container > 0 && l + r > budget) {
    const leftSlack = left ? Math.max(0, l - left.min) : 0
    const rightSlack = right ? Math.max(0, r - right.min) : 0
    const slack = leftSlack + rightSlack
    if (slack > 0) {
      const cut = Math.min(l + r - budget, slack)
      const leftCut = right ? Math.round(cut * leftSlack / slack) : cut
      if (left) l = Math.max(left.min, l - leftCut)
      if (right) r = Math.max(right.min, r - (cut - leftCut))
    }

    // Once both panes reach their minimums, reserve up to 40% for the center.
    const centerFloor = Math.min(minCenter, Math.floor(container * 0.4))
    const fallbackBudget = Math.max(160, container - centerFloor)
    if (l + r > budget && l + r > fallbackBudget) {
      const scale = fallbackBudget / (l + r)
      if (left) l = Math.max(140, Math.floor(l * scale))
      if (right) r = Math.max(160, Math.floor(r * scale))
    }
  }

  function bounds(side: { min: number; max: number }, value: number, other: number) {
    const min = Math.min(side.min, value)
    const max = container > 0 ? Math.max(min, Math.min(side.max, budget - other)) : side.max
    return { min: Math.round(min), max: Math.round(max) }
  }
  return {
    ...(left && { left: Math.round(l), leftBounds: bounds(left, l, r) }),
    ...(right && { right: Math.round(r), rightBounds: bounds(right, r, l) }),
    center: Math.max(0, container - Math.round(l) - Math.round(r)),
  }
}
