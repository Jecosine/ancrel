import { useState } from 'react'
import { Button, Drawer, type ResponsiveDrawerProps } from '@ancrel/ui'

export function Sample({ open, ...props }: Pick<ResponsiveDrawerProps, 'open' | 'side' | 'busy' | 'title'>) {
  const [visible, setVisible] = useState(open)
  return <>
    <Button onClick={() => setVisible(true)}>Inspect build</Button>
    <Drawer {...props} open={visible} onOpenChange={setVisible}>
      <p>24 package checks passed.</p><Button onClick={() => setVisible(false)}>Finish inspection</Button>
    </Drawer>
  </>
}
