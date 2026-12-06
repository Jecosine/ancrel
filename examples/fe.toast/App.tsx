'use client'

import { Button, ToastProvider, ToastViewport, useToast } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

function Actions() {
  const { push } = useToast()
  return <>
    <Button onClick={() => push({ message: 'Export queued for 12 files.', tone: 'info' })}>Queue export</Button>
    <Button onClick={() => push({ message: 'Draft saved.', tone: 'success' })}>Save draft</Button>
    <Button onClick={() => push({ message: 'Bundle is at 92% of its budget.', tone: 'warning' })}>Check bundle budget</Button>
    <Button variant="danger" onClick={() => push({ message: 'Draft deleted permanently.', tone: 'danger' })}>Delete draft</Button>
    <Button variant="ghost" onClick={() => push({ message: 'Review request stays until you dismiss it.', tone: 'neutral', durationMs: 0 })}>
      Request review
    </Button>
  </>
}

export default function App() {
  return <ToastProvider durationMs={4500}><Actions /><ToastViewport /></ToastProvider>
}
