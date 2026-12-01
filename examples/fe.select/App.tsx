'use client'

import { Field, Select } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return (
    <Field label="Paper size" required>
      <Select name="paper" placeholder="Choose a size" options={[
        { value: 'a4', label: 'A4' },
        { value: 'letter', label: 'Letter' },
        { value: 'legal', label: 'Legal', disabled: true },
      ]} />
    </Field>
  )
}
