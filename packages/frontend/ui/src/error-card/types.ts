import type { ReactNode } from 'react'
import type { Tone } from '../badge/types.js'

export interface ErrorCardProps {
  title: ReactNode
  detail?: ReactNode
  code?: string
  actions?: ReactNode
  tone?: Tone
  className?: string
}
