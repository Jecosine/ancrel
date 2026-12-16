'use client'

import { Checkbox, Field, Select, Stack } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return (
    <Stack as="section" aria-label="Print settings">
      <Field label="Paper size" description="Legal is out of stock in this printer." required>
        <Select name="paper" placeholder="Choose a size" options={[
          { value: 'a4', label: 'A4' },
          { value: 'letter', label: 'Letter' },
          { value: 'legal', label: 'Legal', disabled: true },
        ]} />
      </Field>
      <Field label="Paper tray" description="Trays are grouped by the unit they belong to.">
        <Select name="tray" defaultValue="tray-2">
          <optgroup label="Main unit">
            <option value="tray-1">Tray 1 · 250 sheets</option>
            <option value="tray-2">Tray 2 · 500 sheets</option>
          </optgroup>
          <optgroup label="Optional feeder">
            <option value="tray-3">Tray 3 · 1,000 sheets</option>
          </optgroup>
        </Select>
      </Field>
      <Checkbox label="Double-sided" name="duplex" />
    </Stack>
  )
}
