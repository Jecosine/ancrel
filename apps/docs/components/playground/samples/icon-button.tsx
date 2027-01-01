import { useState } from 'react'
import { Star, StarFilled } from '@ancrel/icons/model'
import { IconButton, type IconButtonProps } from '@ancrel/ui'

export function Sample({ pressed = false, ...props }: Omit<IconButtonProps, 'icon'>) {
  const [pinned, setPinned] = useState(pressed)
  return <IconButton {...props} icon={pinned ? <StarFilled /> : <Star />} pressed={pinned} onClick={() => setPinned(!pinned)} />
}
