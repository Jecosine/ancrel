'use client'

import { useState } from 'react'
import { ArrowUp } from '@ancrel/icons'
import { cssVar } from '@ancrel/tokens'
import {
  ActionBar, Badge, Button, Checkbox, Divider, FieldGroup, Inline, Slider, Stack, Surface,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const rules = [
  { id: 'R01', route: '/search', time: 246, limit: 200 },
  { id: 'R02', route: '/feed', time: 128, limit: 180 },
  { id: 'R03', route: '/sync', time: 385, limit: 350 },
  { id: 'R04', route: '/assets', time: 94, limit: 120 },
  { id: 'R05', route: '/events', time: 215, limit: 250 },
]

export function Workbench() {
  const [active, inspect] = useState(0)
  const [limits, setLimits] = useState(() => rules.map(rule => rule.limit))
  const [errorsOnly, filter] = useState(false)
  const over = rules.filter((rule, i) => rule.time > limits[i]).length
  const adjust = (limit: number) => setLimits(limits.map((value, i) => i === active ? limit : value))
  const rule = rules[active]
  return <Surface style={{ inlineSize: `min(100%, ${cssVar('comp.editorial.readingWidth')})` }}>
    <Stack gap="snug">
      <Inline justify="between">
        <Inline><strong>请求预算</strong><Badge role="status">{over} / {rules.length} 超时</Badge></Inline>
        <Checkbox label="仅超时" checked={errorsOnly} onCheckedChange={filter} />
      </Inline>
      <Table aria-label="接口耗时">
        <TableHeader><TableRow>
          <TableHead>规则</TableHead><TableHead>路径</TableHead>
          <TableHead numeric>耗时 (ms)</TableHead><TableHead numeric>预算 (ms)</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {rules.map(({ id, route, time }, index) => errorsOnly && time <= limits[index] ? null :
            <TableRow key={id} selected={index === active}>
              <TableCell><Button size="sm" variant="soft" tone={active === index ? 'accent' : 'neutral'}
                aria-pressed={active === index} onClick={() => inspect(index)}>{id}</Button></TableCell>
              <TableCell mono>{route}</TableCell>
              <TableCell numeric>{time > limits[index] ? <Badge tone="danger">{time} <ArrowUp size={12} label="超时" /></Badge> : time}</TableCell>
              <TableCell numeric>{limits[index]}</TableCell>
            </TableRow>)}
          {errorsOnly && !over && <TableRow><TableCell colSpan={4}>全部在预算内</TableCell></TableRow>}
        </TableBody>
      </Table>
      <Divider />
      <FieldGroup title={`规则检查器 · ${rule.id} · ${rule.route}`} gap="tight">
        <Slider label="超时阈值" showValue min={50} max={500} step={10}
          formatValue={value => value + ' ms'} value={limits[active]} onValueChange={adjust} />
        <ActionBar justify="between">
          <Badge tone={rule.time > limits[active] ? 'danger' : 'success'}>
            {rule.time > limits[active] ? '超时' : '通过'} · {Math.abs(rule.time - limits[active])} ms
          </Badge>
          <Button size="sm" onClick={() => adjust(rule.limit)}>恢复默认</Button>
        </ActionBar>
      </FieldGroup>
    </Stack>
  </Surface>
}
