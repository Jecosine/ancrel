'use client'

import { useState } from 'react'
import { BottomSheet, Button, type SheetDetent } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [open, setOpen] = useState(false)
  const [detent, setDetent] = useState<SheetDetent>('half')
  const [approved, setApproved] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Review build #4821</Button>
    <p><output>{approved ? 'Approved' : 'Awaiting review'}</output></p>
    <BottomSheet open={open} onOpenChange={setOpen} title="Review build #4821"
      detent={detent} onDetentChange={setDetent}
      description="Check the deployment target and test results."
      footer={<Button variant="primary" onClick={() => { setApproved(true); setOpen(false) }}>Approve build</Button>}>
      <p>core-gateway · staging</p>
      <p>24 checks passed. No new warnings.</p>
    </BottomSheet>
  </>
}
