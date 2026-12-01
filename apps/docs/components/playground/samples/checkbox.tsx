import { useState } from 'react'
import { Checkbox, type CheckboxProps } from '@ancrel/ui'

export function Sample({ checked = false, disabled }: CheckboxProps) {
  const [enabled, setEnabled] = useState(checked)
  return <Checkbox label="Email updates" disabled={disabled} checked={enabled} onCheckedChange={setEnabled} />
}
