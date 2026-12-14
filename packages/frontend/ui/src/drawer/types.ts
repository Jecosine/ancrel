import type { DialogProps } from '../dialog/types.js'

export interface DrawerProps extends DialogProps {
  side?: 'right' | 'left'
}

export interface ResponsiveDrawerProps extends DialogProps {
  side?: 'left' | 'right' | 'bottom'
}
