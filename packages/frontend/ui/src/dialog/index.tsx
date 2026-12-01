import * as React from 'react'
import { Modal } from '../overlay/modal.js'
import type { DialogProps } from './types.js'

export const Dialog = React.forwardRef<HTMLDivElement, DialogProps>(function Dialog(props, ref) {
  return <Modal {...props} ref={ref} component="Dialog" />
})
