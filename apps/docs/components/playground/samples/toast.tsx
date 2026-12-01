import { Button, ToastProvider, ToastViewport, useToast } from '@ancrel/ui'

function Notify({ message }: { message: string }) {
  const { push } = useToast()
  return <Button onClick={() => push({ message, tone: 'success' })}>Save draft</Button>
}

export function Sample({ message }: { message: string }) {
  return <ToastProvider><Notify message={message} /><ToastViewport /></ToastProvider>
}
