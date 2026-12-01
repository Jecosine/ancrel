import { useState } from 'react'
import { FilterBar } from '@ancrel/workspace'

export function Sample({ placeholder }: { placeholder: string }) {
  const [query, setQuery] = useState('')
  const files = ['index.ts', 'notes.md', 'theme.css'].filter(name => name.includes(query))
  return <>
    <FilterBar label="Find a file" placeholder={placeholder} value={query} onValueChange={setQuery} />
    <ul>{files.map(file => <li key={file}>{file}</li>)}</ul>
  </>
}
