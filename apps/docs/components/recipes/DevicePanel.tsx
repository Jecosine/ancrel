'use client'

import { useState } from 'react'
import { cssVar } from '@ancrel/tokens'
import {
  ActionBar, Badge, Button, Checkbox, ChoiceGroup, Divider, Field, FieldGroup,
  Grid, Inline, SegmentedControl, Select, Slider, Stack, Surface,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const options = (...values: string[]) => values.map(value => ({ value, label: value }))
const languages = options('普通话', '英语', '日语', '粤语')
const scrollArea = {
  gridAutoRows: cssVar('sys.size.hitTarget'),
  maxBlockSize: `calc(3 * ${cssVar('sys.size.hitTarget')} + 2 * ${cssVar('sys.space.tight')})`,
  overflowY: 'auto',
} as const
const enginePicker = { flex: '1 1 auto' }
const policies = options('仅关键事件', '全部动态', '完成时')
const tabs = options('设备与声线', '引擎配置', '状态')
const dot = <span className="ac-ChoiceGroupDot" />

export function DevicePanel() {
  const [tab, setTab] = useState('设备与声线')
  const [mic, setMic] = useState('内建麦克风')
  const [mode, setMode] = useState('主动播报')
  const [voice, setVoice] = useState('清和')
  const [input, setInput] = useState('普通话')
  const [output, setOutput] = useState('普通话')
  const [rate, setRate] = useState(1)
  const [engine, setEngine] = useState('本地语音')
  const [running, setRunning] = useState(false)
  const [preview, setPreview] = useState(false)
  const [projects, setProjects] = useState(() =>
    ['Studio', 'Atlas', 'Notebook', 'Desktop', 'Archive'].map((name, i) => ({
      name, checked: i < 2, policy: policies[i % policies.length].value,
    })))
  const followed = projects.filter(p => p.checked)
  const update = (name: string, change: { checked?: boolean; policy?: string }) =>
    setProjects(list => list.map(p => p.name === name ? { ...p, ...change } : p))

  return <Surface as="section" aria-label="语音设置" border="none"
    style={{ inlineSize: `min(100%, ${cssVar('comp.drawer.maxWidth')})`, boxShadow: cssVar('sys.shadow.soft') }}>
    <Stack>
      <SegmentedControl aria-label="设置视图" fullWidth options={tabs} value={tab} onValueChange={setTab} />
      {tab === '设备与声线' && <>
        <FieldGroup as="div" gap="snug" title={<Inline justify="between">
          音频与提醒
          <Badge role="status" tone={mode === '主动播报' ? 'success' : 'neutral'}>
            {mode === '主动播报' ? '● 播报已开启' : mode === '静音' ? '已静音' : '提醒已暂停'}
          </Badge>
        </Inline>}>
          <Select aria-label="麦克风" options={options('内建麦克风', 'USB 麦克风', '蓝牙耳机')} value={mic}
            onChange={e => setMic(e.target.value)} />
          <ChoiceGroup aria-label="提醒方式" columns={3} options={[{ value: '静音', label: '静音' }, { value: '主动播报', label: '主动播报', leading: dot },
            { value: '免打扰', label: '免打扰' }]}
            value={mode} onValueChange={setMode} />
        </FieldGroup>
        <Divider />
        <FieldGroup title={`项目关注策略 · ${followed.length}/${projects.length}`} gap="snug">
          <Stack role="region" aria-label="关注项目" tabIndex={0} gap="tight" style={scrollArea}>
            {projects.map(({ name, checked, policy }) =>
              <Inline key={name} justify="between" wrap={false}>
                <Checkbox shape="circle" label={name} checked={checked} onCheckedChange={next => update(name, { checked: next })} />
                <Select size="sm" aria-label={name + ' 关注策略'} options={policies} value={policy} disabled={!checked}
                  onChange={e => update(name, { policy: e.target.value })} />
              </Inline>)}
          </Stack>
        </FieldGroup>
        <Divider />
        <FieldGroup title="角色与语种" gap="snug">
          <ChoiceGroup aria-label="声线" columns={4} options={options('清和', '晓岚', '松风', '知夏')}
            value={voice} onValueChange={setVoice} />
          <Grid columns={2}>
            <Field label="识别语言"><Select options={languages} value={input} onChange={e => setInput(e.target.value)} /></Field>
            <Field label="播报语言"><Select options={languages} value={output} onChange={e => setOutput(e.target.value)} /></Field>
          </Grid>
          <Slider layout="inline" label="语速" showValue value={rate} min={0.5} max={1.5} step={0.05}
            formatValue={n => n.toFixed(2) + '×'} onValueChange={setRate} />
        </FieldGroup>
        <Divider />
      </>}
      {tab === '状态' ? <FieldGroup title={running ? '助手运行中' : '助手待机'}>
        <span>{mic} · {input} → {output}</span>
        <span>{engine} · {voice} · {rate.toFixed(2)}× · {mode}</span>
        {followed.length === 0 && <span>暂未关注项目</span>}
        {followed.map(project => <Inline key={project.name} justify="between">
          {project.name}<Badge>{project.policy}</Badge>
        </Inline>)}
      </FieldGroup> : <FieldGroup title="语音引擎" gap="snug">
        <Inline wrap={false}>
          <Stack style={enginePicker}>
            <Select aria-label="语音引擎" options={options('本地语音', '云端自然语音')} value={engine}
              onChange={e => setEngine(e.target.value)} />
          </Stack>
          <Button variant="soft" tone="neutral" aria-pressed={preview} onClick={() => setPreview(!preview)}>
            {preview ? '收起' : '试听'}
          </Button>
        </Inline>
        {preview && <Surface tone="sunken" border="none" role="status">
          {voice} · {output} · {rate.toFixed(2)}×「你好，今天的任务都已完成。」
        </Surface>}
        {tab === '引擎配置' && <span>{engine === '本地语音' ? '使用设备自带声线，可离线播报。' : '使用在线合成，需要保持网络连接。'}</span>}
      </FieldGroup>}
      <ActionBar>
        <Button fullWidth variant="soft" tone="accent" onClick={() => setRunning(!running)}>
          {running ? '停止语音助手' : '启动语音助手'}
        </Button>
      </ActionBar>
    </Stack>
  </Surface>
}
