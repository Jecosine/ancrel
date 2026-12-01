import { SafeImage, type SafeImageProps } from '@ancrel/ui'

export function Sample(props: SafeImageProps) {
  return <SafeImage {...props} width={72} height={48}
    src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 72 48'%3E%3Crect width='72' height='48' fill='silver'/%3E%3Cpath d='M0 48 25 9 42 32 54 19 72 48z' fill='slategray'/%3E%3C/svg%3E" />
}
