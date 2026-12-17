import { SegmentedControl, type SegmentedControlProps } from '@ancrel/ui'

const options = [
  { value: '日', label: '日' },
  { value: '周', label: '周' },
  { value: '归档', label: '归档', disabled: true },
]

export function Sample(props: Pick<SegmentedControlProps, 'size' | 'fullWidth'>) {
  return <SegmentedControl {...props} aria-label="分段切换" options={options} defaultValue="日" />
}
