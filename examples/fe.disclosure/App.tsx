'use client'

import { Disclosure } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  return <Disclosure summary="Formatting details">
    <ul><li>Trim trailing spaces</li><li>Keep paragraph breaks</li></ul>
  </Disclosure>
}
