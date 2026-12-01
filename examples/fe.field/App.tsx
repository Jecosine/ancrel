'use client'

import { Field, TextInput } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return (
    <Field label="File name" description="Include the file extension." required>
      <TextInput name="filename" placeholder="notes.txt" leading={<span aria-hidden="true">/</span>} />
    </Field>
  )
}
