'use client'

import { useState } from 'react'
import { Button, ErrorCard, Field, TextInput } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

// Saving a document failed because the title is taken. The card offers the one action
// the caller can perform here: rename and save again.
export default function App() {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('Untitled')
  return editing ? <form onSubmit={event => { event.preventDefault(); setEditing(false) }}>
    <Field label="Document title" description="A title no other document already uses.">
      <TextInput name="title" value={title} onChange={event => setTitle(event.currentTarget.value)} />
    </Field>
    <Button type="submit" variant="primary">Save title</Button>
    <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
  </form> : <ErrorCard title="Document title already in use" tone="warning" code="E_DUPLICATE"
    detail="Choose another title to save a separate copy."
    actions={<Button onClick={() => setEditing(true)}>Rename document</Button>} />
}
