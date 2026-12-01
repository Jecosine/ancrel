import { Select, type SelectProps } from '@ancrel/ui'

export function Sample(props: SelectProps) {
  return <Select {...props} aria-label="Environment" options={[
    { value: 'staging', label: 'Staging' }, { value: 'production', label: 'Production' },
  ]} />
}
