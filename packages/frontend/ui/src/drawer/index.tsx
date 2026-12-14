import * as React from 'react'
import { Modal } from '../overlay/modal.js'
import type { DrawerProps } from './types.js'

export const Drawer = React.forwardRef<HTMLDivElement, DrawerProps>(function Drawer(
  { side = 'right', ...props }, ref,
) {
  return <Modal {...props} ref={ref} component="Drawer" side={side} />
})
