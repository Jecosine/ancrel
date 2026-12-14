import type { DialogProps } from '../dialog/types.js'

export interface DrawerProps extends DialogProps {
  /** @default right */
  side?: 'right' | 'left'
}

export interface ResponsiveDrawerProps extends DialogProps {
  /** @default right */
  side?: 'left' | 'right' | 'bottom'
}
