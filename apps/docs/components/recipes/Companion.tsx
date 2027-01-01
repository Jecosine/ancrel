'use client'

import { useState } from 'react'
import { ArrowUp, Settings } from '@ancrel/icons'
import { cssVar } from '@ancrel/tokens'
import {
  Badge, Button, Disclosure, Divider, IconButton, Inline, SegmentedControl, Stack, Surface, TextInput,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const sessions = ['今日安排', '阅读笔记', '灵感']
const context = ['下午有两场会议，第一场在 14:00。', '已整理三段摘录，等你添加批注。', '本周收集了五条设计灵感。']

const grow = { flex: 1, minWidth: 0 }
const inputSlot = { ...grow, display: 'grid' }
const fullRow = { inlineSize: '100%' }
const follow = ['查看完整链路', '切换关注策略']

export function Companion() {
  const [session, select] = useState(sessions[0])
  const [listening, listen] = useState(false)
  const [locked, lock] = useState(false)
  const [replays, replay] = useState(0)
  const [drafts, setDrafts] = useState<Record<string, string>>({ 今日安排: '帮我整理下午的会议议程' })
  const [messages, setMessages] = useState<Record<string, string>>({})
  const draft = drafts[session] ?? ''
  const edit = (text: string) => setDrafts({ ...drafts, [session]: text })
  const send = () => {
    if (!draft.trim()) return
    setMessages({ ...messages, [session]: draft.trim() })
    edit('')
  }
  return <Surface as="aside" aria-label="随身助手" border="none"
    style={{ inlineSize: `min(100%, ${cssVar('comp.showcase.mobileWidth')})`, boxShadow: cssVar('sys.shadow.soft') }}>
    <Stack gap="section">
      <Stack>
        <Inline wrap={false}>
          <div style={inputSlot}>
            <TextInput type="search" aria-label="搜索会话" placeholder="搜索会话" />
          </div>
          <Button variant="soft" tone="warning" aria-pressed={locked} onClick={() => lock(!locked)}>
            {locked ? '已锁定' : '锁定'}
          </Button>
          <IconButton variant="soft" aria-label="设置" icon={<Settings />} />
        </Inline>
        <Inline justify="between"><strong>随身助手</strong><Badge tone="success">在线</Badge></Inline>
        <SegmentedControl aria-label="会话" fullWidth value={session} onValueChange={next => {
          select(next)
          listen(false)
        }} options={sessions.map(value => ({ value, label: value }))} />
      </Stack>
      <Stack align="center" padding="inset">
        <svg width="88" height="56" viewBox="0 0 88 56" aria-hidden="true" stroke={cssVar('sys.accent.solid')}
          strokeWidth="5" strokeLinecap="round">
          {[8, 20, 12, 32, 48, 24, 36, 14, 8].map((h, index) =>
            <path key={index} d={`M${4 + index * 10} ${28 - h / 2}v${h}`} />)}
        </svg>
        <strong>{listening ? '正在聆听…' : '想聊点什么？'}</strong>
        <Inline wrap={false} style={fullRow}>
          <div style={grow}>
            <Button variant="primary" tone="accent" fullWidth aria-pressed={listening}
              onClick={() => listen(!listening)}>{listening ? '结束收音' : '开始收音'}</Button>
          </div>
          <Button variant="soft" tone="neutral" disabled={!listening} onClick={() => listen(false)}>停播</Button>
        </Inline>
      </Stack>
      <Surface tone="sunken" border="none" padding="snug">
        <Disclosure summary={<Inline>{session + ' · 任务动态'}<Badge tone="info">进行中</Badge></Inline>} defaultOpen>
          <span>{context[sessions.indexOf(session)]}</span>
        </Disclosure>
      </Surface>
      <Surface tone="sunken" border="none" padding="snug">
        <Stack gap="snug">
          <span>{replays ? `已重播 ${replays} 次。` : '已整理好下午的议程，第一场会议在 14:00。'}</span>
          <Inline>
            <Button variant="soft" tone="accent" size="sm" onClick={() => replay(replays + 1)}>重播</Button>
            {follow.map(text => <Button key={text} variant="soft" size="sm" onClick={() => edit(text)}>{text}</Button>)}
          </Inline>
        </Stack>
      </Surface>
      <Stack as="form" onSubmit={event => {
        event.preventDefault()
        send()
      }}>
        <Divider />
        {messages[session] && <span role="status">已发送 · {messages[session]}</span>}
        <Inline wrap={false}>
          <div style={inputSlot}>
            <TextInput aria-label="消息" placeholder="写下你的问题…" value={draft} onChange={e => edit(e.target.value)} />
          </div>
          <IconButton type="submit" variant="primary" tone="accent" shape="circle" aria-label="发送"
            icon={<ArrowUp />} disabled={!draft.trim()} />
        </Inline>
      </Stack>
    </Stack>
  </Surface>
}
