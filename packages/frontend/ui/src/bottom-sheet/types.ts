import type { DialogProps } from '../dialog/types.js'

export type SheetDetent = 'peek' | 'half' | 'full'

export interface BottomSheetProps extends DialogProps {
  detents?: readonly SheetDetent[]
  detent?: SheetDetent
  defaultDetent?: SheetDetent
  onDetentChange?(detent: SheetDetent): void
  modal?: boolean
  closeLabel?: string
  resizeLabel?: string
}
