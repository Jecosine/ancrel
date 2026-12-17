'use client'

import { useState } from 'react'
import { cssVar } from '@ancrel/tokens'
import {
  ActionBar, Badge, Button, Disclosure, Divider, Field, Inline, SegmentedControl, Stack, Surface, TextInput,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const sessions = ['今日安排', '阅读笔记', '灵感']
const context = ['下午有两场会议，第一场在 14:00。', '已整理三段摘录，等你添加批注。', '本周收集了五条设计灵感。']

export function Companion() {
  const [session, select] = useState(sessions[0])
  const [listening, listen] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({ 今日安排: '帮我整理下午的会议议程' })
  const [messages, setMessages] = useState<Record<string, string>>({})
  const draft = drafts[session] ?? ''
  const edit = (text: string) => setDrafts({ ...drafts, [session]: text })
  return <Surface as="aside" aria-label="随身助手" border="none"
    style={{ inlineSize: `min(100%, ${cssVar('comp.showcase.mobileWidth')})`, boxShadow: cssVar('sys.shadow.soft') }}>
    <Stack gap="section">
      <Stack>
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
        <Button variant="soft" tone="accent" fullWidth aria-pressed={listening}
          onClick={() => listen(!listening)}>{listening ? '结束语音' : '开始语音对话'}</Button>
      </Stack>
      <Surface tone="sunken" border="none" padding="snug">
        <Disclosure summary={session + ' · 会话摘要'} defaultOpen>
          <span>{context[sessions.indexOf(session)]}</span>
        </Disclosure>
      </Surface>
      <Stack as="form" onSubmit={event => {
        event.preventDefault()
        if (!draft.trim()) return
        setMessages({ ...messages, [session]: draft.trim() })
        edit('')
      }}>
        <Divider />
        {messages[session] && <span role="status">已发送 · {messages[session]}</span>}
        <Field label="消息"><TextInput placeholder="写下你的问题…" value={draft} onChange={e => edit(e.target.value)} /></Field>
        <ActionBar justify="between">
          <Button variant="ghost" onClick={() => edit('帮我整理一下' + session)}>填入示例</Button>
          <Button type="submit" variant="soft" tone="accent" disabled={!draft.trim()}>发送 ↑</Button>
        </ActionBar>
      </Stack>
    </Stack>
  </Surface>
}
