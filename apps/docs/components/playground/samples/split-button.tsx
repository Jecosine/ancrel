import { useState } from 'react'
import { SplitButton, type SplitButtonProps } from '@ancrel/ui'

export function Sample(props: Pick<SplitButtonProps, 'busy' | 'disabled' | 'size'>) {
  const [status, setStatus] = useState('')
  return <>
    <SplitButton {...props} onClick={() => setStatus('Saved')}
      items={[{ id: 'copy', label: 'Save a copy', onSelect: () => setStatus('Copied') }]}>Save</SplitButton>
    <output>{status}</output>
  </>
}
