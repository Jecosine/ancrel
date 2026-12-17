import { ChoiceGroup, type ChoiceGroupProps } from '@ancrel/ui'

const options = [
  { value: '静音', label: '静音' },
  { value: '消息', label: '消息' },
  { value: '电话', label: '电话', disabled: true },
]

export function Sample(props: Pick<ChoiceGroupProps, 'columns'>) {
  return <ChoiceGroup {...props} aria-label="块级选择" options={options} defaultValue="消息" />
}
