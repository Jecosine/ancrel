import { useState } from 'react'
import { X } from '@ancrel/icons'
import { Button, Select } from '@ancrel/ui'
import { FilterBar, type FilterBarProps } from '@ancrel/workspace'

export function Sample({ placeholder, narrowMode }: Pick<FilterBarProps, 'placeholder' | 'narrowMode'>) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('.ts')
  const files = ['index.ts', 'notes.md', 'theme.css'].filter(name => name.includes(query) && name.endsWith(type))
  return <>
    <FilterBar label="Find a file" placeholder={placeholder} value={query} onValueChange={setQuery}
      narrowMode={narrowMode} activeChips={type ? <Button aria-label={'Remove ' + type + ' filter'} trailingIcon={<X size={12} />} onClick={() => setType('')}>{type}</Button> : null}
      filters={<Select aria-label="File type" value={type} onChange={event => setType(event.target.value)}>
        <option value="">All files</option><option>.ts</option><option>.md</option><option>.css</option>
      </Select>} />
    <ul>{files.map(file => <li key={file}>{file}</li>)}</ul>
  </>
}
