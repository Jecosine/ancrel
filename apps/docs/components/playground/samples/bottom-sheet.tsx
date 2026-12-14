import { useState } from 'react'
import { BottomSheet, Button, type BottomSheetProps } from '@ancrel/ui'

export function Sample({ open, ...props }: Pick<BottomSheetProps, 'open' | 'modal' | 'defaultDetent' | 'title'>) {
  const [visible, setVisible] = useState(open)
  return <>
    <Button onClick={() => setVisible(true)}>Inspect checks</Button>
    <BottomSheet {...props} open={visible} onOpenChange={setVisible}>
      <p>core-gateway · #4821</p>
      <p>24 checks passed in 38 seconds.</p>
    </BottomSheet>
  </>
}
