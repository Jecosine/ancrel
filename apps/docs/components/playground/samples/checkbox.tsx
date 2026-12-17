import { useState } from 'react'
import { Checkbox, type CheckboxProps } from '@ancrel/ui'

export function Sample({ checked = false, disabled, shape }: CheckboxProps) {
  const [enabled, setEnabled] = useState(checked)
  return <Checkbox label="Email updates" disabled={disabled} shape={shape} checked={enabled} onCheckedChange={setEnabled} />
}
