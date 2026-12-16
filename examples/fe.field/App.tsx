'use client'

import { useState, type FormEvent } from 'react'
import { Button, Field, TextInput } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = name.trim()
    setError(value ? undefined : 'Enter a file name before saving.')
    setSaved(value ? `Saved ${value}.` : '')
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field label="File name" description="Include the file extension." error={error} required
        action={name ? <Button size="sm" variant="ghost" aria-label="Clear file name" onClick={() => setName('')}>Clear</Button> : undefined}>
        <TextInput name="filename" value={name} placeholder="notes.txt"
          onChange={event => setName(event.currentTarget.value)}
          leading={<span aria-hidden="true">/</span>}
          trailing={<span aria-hidden="true">.md</span>} />
      </Field>
      <Button type="submit" variant="primary">Save file</Button>
      <p role="status">{saved}</p>
    </form>
  )
}
