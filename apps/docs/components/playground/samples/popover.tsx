import { useState } from 'react'
import { Button, Popover, type PopoverProps } from '@ancrel/ui'

export function Sample({ open, defaultOpen, ...props }: Pick<PopoverProps, 'open' | 'defaultOpen' | 'placement' | 'aria-label'>) {
  const [visible, setVisible] = useState(open || defaultOpen || false)
  return <Popover {...props} open={visible} onOpenChange={setVisible} trigger={<Button>Display options</Button>}>
    <label><input type="checkbox" /> Show page numbers</label>
  </Popover>
}
