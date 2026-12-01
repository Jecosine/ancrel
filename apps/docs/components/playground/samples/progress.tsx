import { Progress, type ProgressProps } from '@ancrel/ui'

export function Sample(props: Pick<ProgressProps, 'value' | 'max' | 'indeterminate'>) {
  return <Progress {...props} label="Checks completed" />
}
