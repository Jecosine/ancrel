'use client'

import { Checkbox } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return (
    <fieldset>
      <legend>Print options</legend>
      <Checkbox label="Include page numbers" name="pageNumbers" defaultChecked />
      <Checkbox label="Double-sided" name="duplex" />
    </fieldset>
  )
}
