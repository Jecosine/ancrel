import { useState } from 'react'
import { ActionBar, Badge, Button, CodeBlock, Field, FieldGroup, Grid, Inline, Select, SplitButton, Stack, Step, Steps, Surface, TextInput } from '@ancrel/ui'
import { DomainBar, MetadataStrip, PageOutline } from '@ancrel/workspace'
import { ShowcaseStage } from '@ancrel/workspace/showcase'
import { ComponentGallery, GalleryCell, ShowcaseSection, StateRow } from '../stage'

function CodeGallery() {
  const command = 'pnpm test'
  return <ShowcaseSection title="终端与配置文件" description="复制终端命令时，提示符留在画面上。">
    <ComponentGallery columns={2}>
      <GalleryCell label="contrast · shell">
        <CodeBlock language="sh" code={command} tone="contrast"><code><span aria-hidden="true">$ </span>{command}</code></CodeBlock>
      </GalleryCell>
      <GalleryCell label="surface · JSON">
        <CodeBlock filename="package.json" code={'{ "private": true }'} />
      </GalleryCell>
    </ComponentGallery>
  </ShowcaseSection>
}

function SplitGallery() {
  const [result, setResult] = useState('Draft')
  const items = [{ id: 'schedule', label: 'Schedule for Monday', onSelect: () => setResult('Scheduled') }]
  return <ShowcaseSection title="发布操作" description="选择立即发布或排期，再比较等待和不可用状态。">
    <StateRow label="Ready"><SplitButton items={items} variant="primary" onClick={() => setResult('Published')}>Publish</SplitButton>
      <output>{result}</output></StateRow>
    <StateRow label="Saving"><SplitButton items={items} busy>Publish</SplitButton></StateRow>
    <StateRow label="No permission"><SplitButton items={items} disabled>Publish</SplitButton></StateRow>
  </ShowcaseSection>
}

function StepsGallery() {
  return <ShowcaseSection title="可选步骤与检查点">
    <Steps layout="split">
      <Step title="检查依赖" aside={<CodeBlock language="sh" code="pnpm list" tone="contrast" />}>确认工作区中只有一个 React 版本。</Step>
      <Step title="可选 · 记录结果" step="+" aside={<CodeBlock code="pnpm list --json > report.json" />}>把版本清单附在评审记录里。</Step>
      <Step title="完成"><Badge tone="success">Ready</Badge> 可以开始构建。</Step>
    </Steps>
  </ShowcaseSection>
}

function DomainGallery() {
  const [active, select] = useState('Builds')
  const items = ['Builds', 'Checks', 'History'].map(id => ({ id, label: id, onSelect: select }))
  return <ShowcaseSection title="切换项目视图" description="在完整工具栏与紧凑导航中切换同一个项目。">
    <DomainBar aria-label="Project tools" brand={<strong>Orbit</strong>} meta={<Badge>Beta</Badge>}
      activeId={active} items={items} actions={<Button size="sm" onClick={() => select('Builds')}>Reset</Button>} />
    <DomainBar aria-label="Compact project" activeId={active} items={items} />
    <output>{active}</output>
  </ShowcaseSection>
}

function OutlineGallery() {
  const items = [{ id: 'outline-setup', title: 'Installation' }, { id: 'outline-check', title: 'Verify', level: 3 as const }]
  const [current, select] = useState(items[0].id)
  return <ShowcaseSection title="分级目录与当前小节">
    <ComponentGallery columns={2}>
      <GalleryCell label="Controlled">
        <PageOutline items={items} title="Install guide" activeId={current}
          onSelectItem={(item, event) => { event.preventDefault(); select(item.id) }} />
      </GalleryCell>
      <GalleryCell label="Selected section">
        <p id="outline-setup" hidden={current !== items[0].id}>Install the dependencies.</p>
        <p id="outline-check" hidden={current !== items[1].id}>Run the test suite.</p>
      </GalleryCell>
    </ComponentGallery>
  </ShowcaseSection>
}

function MetadataGallery() {
  const items = [{ id: 'package', label: 'Package', value: '@ancrel/workspace' },
    { id: 'status', label: 'Status', value: 'Preview', tone: 'warning' as const }]
  return <ShowcaseSection title="正文摘要与详情面板">
    {(['inline', 'inspector'] as const).map(variant => <GalleryCell key={variant} label={variant}>
      <MetadataStrip variant={variant} items={items} importSnippet="import { PageOutline } from '@ancrel/workspace'" />
    </GalleryCell>)}
  </ShowcaseSection>
}

function StageGallery() {
  return <ShowcaseSection title="代码优先与移动预览">
    <ShowcaseStage defaultView="code" language="tsx" code={'<Badge tone="success">Verified</Badge>'}>
      <Badge tone="success">Verified</Badge>
    </ShowcaseStage>
    <ShowcaseStage defaultViewport="mobile" showThemeControl showDensityControl>
      <Badge tone="info" variant="outline">Touch preview</Badge>
    </ShowcaseStage>
  </ShowcaseSection>
}

function LayoutGallery() {
  return <ShowcaseSection title="字段分组与操作栏" description="宽容器中字段分两列，重置按钮跟随标签，底部操作栏用分隔线与内容隔开。">
    <Surface padding="inset">
      <Stack gap="gap">
        <FieldGroup title="连接设置" description="保存前可随时修改。" columns="form">
          <Field label="名称" action={<Button size="sm" variant="ghost">重置</Button>}><TextInput defaultValue="Atlas" /></Field>
          <Field label="协议"><Select options={[{ value: 'https', label: 'HTTPS' }, { value: 'ws', label: 'WebSocket' }]} /></Field>
        </FieldGroup>
        <Grid columns={3} gap="snug">
          <Surface tone="sunken" padding="snug" radius="md" border="none">延迟 42 ms</Surface>
          <Surface tone="sunken" padding="snug" radius="md" border="none">区域 eu-west</Surface>
          <Surface tone="sunken" padding="snug" radius="md" border="none">版本 3</Surface>
        </Grid>
        <ActionBar divider padding="snug" justify="between">
          <Inline><Badge tone="success">已连接</Badge></Inline>
          <Inline><Button>取消</Button><Button variant="primary">保存</Button></Inline>
        </ActionBar>
      </Stack>
    </Surface>
  </ShowcaseSection>
}

export const editorialGalleries = {
  'fe.layout': LayoutGallery,
  'fe.code-block': CodeGallery, 'fe.split-button': SplitGallery, 'fe.steps': StepsGallery,
  'fe.domain-bar': DomainGallery, 'fe.page-outline': OutlineGallery,
  'fe.metadata-strip': MetadataGallery, 'fe.showcase-stage': StageGallery,
}
