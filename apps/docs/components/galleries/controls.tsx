import { ChoiceGroup, SegmentedControl, Slider } from '@ancrel/ui'
import { ShowcaseSection } from '../stage'

const Dot = () => <span className="ac-ChoiceGroupDot" />

export const controlGalleries = {
  'fe.segmented-control': () => <ShowcaseSection title="紧凑工具栏">
    <SegmentedControl size="sm" aria-label="显示方式" defaultValue="list" options={[
      { value: 'list', label: '列表' }, { value: 'grid', label: '网格' },
    ]} />
  </ShowcaseSection>,
  'fe.choice-group': () => <>
    <ShowcaseSection title="多选通知渠道">
      <ChoiceGroup<string> type="multiple" aria-label="通知渠道" defaultValue={['mail']} columns={2} options={[
        { value: 'mail', label: '邮件', description: '每日摘要' },
        { value: 'push', label: '推送', description: '实时消息' },
      ]} />
    </ShowcaseSection>
    <ShowcaseSection title="状态圆点">
      <ChoiceGroup aria-label="提醒方式" columns={3} defaultValue="live" options={[
        { value: 'mute', label: '静音' },
        { value: 'live', label: '主动播报', leading: <Dot /> },
        { value: 'quiet', label: '免打扰' },
      ]} />
    </ShowcaseSection>
  </>,
  'fe.slider': () => <>
    <ShowcaseSection title="按档位调整">
      <Slider label="每页条数" min={10} max={50} step={10} defaultValue={20} showValue />
    </ShowcaseSection>
    <ShowcaseSection title="单行布局">
      <Slider layout="inline" label="语速" min={0.5} max={1.5} step={0.05} defaultValue={1.08} showValue
        formatValue={n => n.toFixed(2) + '×'} />
    </ShowcaseSection>
  </>,
}
