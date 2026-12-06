'use client'

import { useState } from 'react'
import { Badge, Button, Checkbox, Field, Popover, Select } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [branch, setBranch] = useState('main')
  const [failing, setFailing] = useState(false)
  const [mine, setMine] = useState(false)
  const count = Number(branch !== 'main') + Number(failing) + Number(mine)

  return <>
    <Popover placement="bottom" aria-label="Check filters" trigger={<Button>Filter checks</Button>}>
      <Field label="Branch" description="Checks run on the selected branch.">
        <Select value={branch} onChange={event => setBranch(event.currentTarget.value)}>
          <option value="main">main</option>
          <option value="release/0.4.2">release/0.4.2</option>
          <option value="fix/gallery-overflow">fix/gallery-overflow</option>
        </Select>
      </Field>
      <Checkbox label="Only failing checks" checked={failing} onCheckedChange={setFailing} />
      <Checkbox label="Only checks I triggered" checked={mine} onCheckedChange={setMine} />
      <Button variant="primary">Apply filters</Button>
    </Popover>
    <Badge>{count === 0 ? 'No filters' : count === 1 ? '1 active filter' : count + ' active filters'}</Badge>
  </>
}
