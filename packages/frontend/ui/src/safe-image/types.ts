import type { ReactNode, ImgHTMLAttributes } from 'react'

export interface SafeImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'style'> {
  alt: string
  fallback?: ReactNode
  onLoadError?(src: string): void
}
