'use client'

import { useState } from 'react'
import { Button, ErrorCard } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [editing, setEditing] = useState(false)
  return editing ? <label>Document title <input defaultValue="Untitled" /></label> :
    <ErrorCard title="Document title already in use" tone="warning" code="E_DUPLICATE"
      detail="Choose another title to save a separate copy."
      actions={<Button onClick={() => setEditing(true)}>Rename document</Button>} />
}
