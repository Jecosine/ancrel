import { ErrorCard, type ErrorCardProps } from '@ancrel/ui'

export function Sample(props: Pick<ErrorCardProps, 'tone' | 'code'>) {
  return <ErrorCard {...props} title="Upload interrupted" detail="Reconnect to resume the upload." />
}
