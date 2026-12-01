import * as React from 'react'
import type { SafeImageProps } from './types.js'

export const SafeImage = React.forwardRef<HTMLImageElement, SafeImageProps>(() => null)
SafeImage.displayName = 'SafeImage'
