'use client'

import { useState } from 'react'
import { ArrowRight } from '@ancrel/icons'
import { cssVar } from '@ancrel/tokens'
import { ActionBar, Badge, Button, ChoiceGroup, Divider, FieldGroup, Inline, Stack, Surface } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const questions = [
  {
    prompt: '哪一处细节最能说明风停了？', choices: ['暮色渐浓', '水面像一面镜子', '远处传来钟声'],
    answer: '水面像一面镜子', reason: '倒影完整，说明没有风吹皱水面。',
  },
  {
    prompt: '哪一种感官帮助你判断时间？', choices: ['视觉', '嗅觉', '触觉'],
    answer: '视觉', reason: '「暮色渐浓」让人从光线的变化推断出傍晚。',
  },
]

export function StudyCard() {
  const [index, setIndex] = useState(0)
  const [choice, choose] = useState('')
  const [checked, check] = useState(false)
  const { prompt, choices, answer, reason } = questions[index]
  const correct = choice === answer
  return <Surface as="article" padding="section" border="none"
    style={{ inlineSize: `min(100%, ${cssVar('comp.drawer.maxWidth')})`, boxShadow: cssVar('sys.shadow.soft') }}>
    <Stack gap="section">
      <Inline justify="between"><Badge>精读 · 写景</Badge><small>{index + 1} / {questions.length}</small></Inline>
      <Stack>
        <strong role="heading" aria-level={2} style={{ fontSize: cssVar('sys.type.heading.2.size') }}>湖畔的傍晚</strong>
        <span>暮色渐浓，水面像一面镜子，映出岸边一排细长的白桦。远处传来钟声，一只水鸟从芦苇间抬起头来。</span>
      </Stack>
      <Divider />
      <FieldGroup title={prompt} gap="snug">
        <ChoiceGroup aria-label={prompt} value={choice} onValueChange={next => {
          choose(next)
          check(false)
        }} options={choices.map(value => ({ value, label: value }))} />
        {checked && <span role="status">{correct ? '答对了。' + reason : '再读一遍，找找原文中的线索。'}</span>}
      </FieldGroup>
      <ActionBar>
        <Button variant="soft" tone="accent" fullWidth disabled={!choice}
          trailingIcon={checked && correct && index < questions.length - 1 ? <ArrowRight size={14} /> : undefined}
          onClick={() => {
          if (!checked) return check(true)
          if (correct) setIndex((index + 1) % questions.length)
          choose('')
          check(false)
        }}>{!checked ? '核对答案' : !correct ? '再试一次' : index === questions.length - 1 ? '重新练习' : '下一题'}</Button>
      </ActionBar>
    </Stack>
  </Surface>
}
