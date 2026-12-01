import { Badge, type BadgeProps } from '@ancrel/ui'

export function Sample(props: Omit<BadgeProps, 'children'>) {
  return <Badge {...props}>Release candidate</Badge>
}
