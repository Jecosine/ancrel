import { useState } from 'react'
import { Button, Dialog, type DialogProps } from '@ancrel/ui'

export function Sample({ open, busy, ...props }: Pick<DialogProps, 'open' | 'busy' | 'title' | 'description'>) {
  const [visible, setVisible] = useState(open)
  return <>
    <Button onClick={() => setVisible(true)}>Review build</Button>
    <Dialog {...props} open={visible} busy={busy} onOpenChange={setVisible}>
      <p>All checks passed.</p>
      <Button onClick={() => setVisible(false)}>{busy ? 'Finish review' : 'Confirm'}</Button>
    </Dialog>
  </>
}
