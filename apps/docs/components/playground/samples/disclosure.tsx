import { Disclosure } from '@ancrel/ui'

export function Sample({ defaultOpen }: { defaultOpen: boolean }) {
  return <Disclosure summary="Build details" defaultOpen={defaultOpen}>24 checks passed in 38 seconds.</Disclosure>
}
