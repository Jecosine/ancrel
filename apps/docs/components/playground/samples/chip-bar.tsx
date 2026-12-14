import { useState } from 'react'
import { Button, ChipBar, type ChipBarProps } from '@ancrel/ui'

export function Sample(props: Pick<ChipBarProps, 'aria-label'>) {
  const [active, setActive] = useState(['Failed'])
  return <ChipBar {...props}>
    {['Running', 'Failed', 'Queued', 'Cancelled', 'Passed'].map(label =>
      <Button key={label}
        aria-pressed={active.includes(label)} onClick={() => setActive(active.includes(label)
          ? active.filter(value => value !== label) : [...active, label])}>{label}</Button>)}
  </ChipBar>
}
