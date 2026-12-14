import * as React from 'react'
import { Modal } from '../overlay/modal.js'
import type { DrawerProps, ResponsiveDrawerProps } from './types.js'

// WorkspaceShell supplies its localized return action internally. The two
// public props interfaces retain the exact Dialog surface plus side.
type InternalDrawerProps = ResponsiveDrawerProps & { 'data-ac-close-label'?: string }

export const Drawer:
  React.ForwardRefExoticComponent<ResponsiveDrawerProps & React.RefAttributes<HTMLDivElement>> &
  React.ForwardRefExoticComponent<DrawerProps & React.RefAttributes<HTMLDivElement>> =
  React.forwardRef<HTMLDivElement, InternalDrawerProps>(function Drawer(
    { side = 'right', 'data-ac-close-label': closeLabel, ...props }, ref,
  ) {
    return <Modal {...props} ref={ref} component="Drawer" side={side} closeLabel={closeLabel} />
  })
