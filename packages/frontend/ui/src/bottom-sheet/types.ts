import type { DialogProps } from '../dialog/types.js'

export type SheetDetent = 'peek' | 'half' | 'full'

export interface BottomSheetProps extends DialogProps {
  detents?: readonly SheetDetent[]
  detent?: SheetDetent
  /** @default half */
  defaultDetent?: SheetDetent
  onDetentChange?(detent: SheetDetent): void
  /** @default true */
  modal?: boolean
  /** @default Close */
  closeLabel?: string
  /** @default Resize sheet */
  resizeLabel?: string
}
