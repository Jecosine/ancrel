import { Button, Tooltip, type TooltipProps } from '@ancrel/ui'

export function Sample(props: Pick<TooltipProps, 'content' | 'placement' | 'delayMs'>) {
  return <Tooltip {...props}><Button>Print document</Button></Tooltip>
}
