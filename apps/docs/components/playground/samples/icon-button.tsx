import { useState } from 'react'
import { IconButton, type IconButtonProps } from '@ancrel/ui'

export function Sample({ pressed = false, ...props }: Omit<IconButtonProps, 'icon'>) {
  const [pinned, setPinned] = useState(pressed)
  return <IconButton {...props} icon="☆" pressed={pinned} onClick={() => setPinned(!pinned)} />
}
