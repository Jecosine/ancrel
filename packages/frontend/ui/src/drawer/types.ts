import type { DialogProps } from '../dialog/types.js'

export interface DrawerProps extends DialogProps {
  /** @default right */
  side?: 'left' | 'right' | 'bottom'
  closeLabel?: string
}
