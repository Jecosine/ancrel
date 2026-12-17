import { ChoiceGroup, SegmentedControl, Slider } from '@ancrel/ui'
import { ShowcaseSection } from '../stage'

export const controlGalleries = {
  'fe.segmented-control': () => <ShowcaseSection title="紧凑工具栏">
    <SegmentedControl size="sm" aria-label="显示方式" defaultValue="list" options={[
      { value: 'list', label: '列表' }, { value: 'grid', label: '网格' },
    ]} />
  </ShowcaseSection>,
  'fe.choice-group': () => <ShowcaseSection title="多选通知渠道">
    <ChoiceGroup<string> type="multiple" aria-label="通知渠道" defaultValue={['mail']} columns={2} options={[
      { value: 'mail', label: '邮件', description: '每日摘要' },
      { value: 'push', label: '推送', description: '实时消息' },
    ]} />
  </ShowcaseSection>,
  'fe.slider': () => <ShowcaseSection title="按档位调整">
    <Slider label="每页条数" min={10} max={50} step={10} defaultValue={20} showValue />
  </ShowcaseSection>,
}
