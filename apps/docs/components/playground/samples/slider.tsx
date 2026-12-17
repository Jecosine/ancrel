import { Slider, type SliderProps } from '@ancrel/ui'

export function Sample(props: SliderProps) {
  return <Slider {...props} label="音量" defaultValue={60} formatValue={n => n + '%'} />
}
