'use client'

/**
 * Batch A galleries: Button, IconButton, Field, Select, Checkbox, Badge, StatusBadge and
 * the design tokens. Each page imports its own gallery through the `<Gallery item>` tag,
 * so nothing here is rendered until a page asks for it.
 *
 * Every specimen follows the stage contract: no specimen sets its own theme, density or
 * type scale, forced states use `data-state`, and `disabled` / `invalid` / `loading` /
 * `aria-pressed` stay real props.
 */

import { useEffect, useRef, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import {
  ActionBar, FieldGroup, Inline, Stack, Surface,
  Badge, Button, Checkbox, Field, IconButton, Select, StatusBadge, Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow, TextInput,
  type ButtonProps, type IconButtonProps, type SelectProps, type Status, type TextInputProps, type Tone,
} from '@ancrel/ui'
import { cssVar, type SysTokenPath } from '@ancrel/tokens'
import { ComponentGallery, GalleryCell, ShowcaseSection, GalleryPreview, StateRow } from '../stage'
import './batch-a.css'

type ForcedState = { 'data-state'?: 'hover' | 'active' | 'focus' }

/* ------------------------------------------------------------------ icons */

const stroke = {
  fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const

const icons = {
  pin: (
    <svg viewBox="0 0 16 16" fill="currentColor" focusable="false">
      <path d="m5 2 6 0-1 4 2 3v1H8.7L8 15l-.7-5H4V9l2-3Z" />
    </svg>
  ),
  link: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8" />
      <path d="M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8" />
    </svg>
  ),
  archive: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <path d="M2.5 4.5h11v2h-11z" />
      <path d="M3.5 6.5v6h9v-6" />
      <path d="M6.5 9h3" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <path d="m3 8 3 3 7-7" />
    </svg>
  ),
  warning: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <path d="m8 2 6.5 11.5h-13Z" />
      <path d="M8 6v3m0 2v.15" />
    </svg>
  ),
  cross: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <path d="m4 4 8 8m0-8-8 8" />
    </svg>
  ),
  info: (
    <svg viewBox="0 0 16 16" {...stroke} focusable="false">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 7.5v4m0-7v.15" />
    </svg>
  ),
}

/* ------------------------------------------------------------------ button */

const buttonVariants = [
  { variant: 'primary', text: 'Publish', hint: '一组操作里的主要操作' },
  { variant: 'secondary', text: 'Save copy', hint: '与主要操作并列的次要操作' },
  { variant: 'ghost', text: 'Preview', hint: '不占视觉重量的辅助操作' },
  { variant: 'danger', text: 'Delete', hint: '不可撤销的破坏性操作' },
] as const

function ButtonRow({ label, hint, ...props }: { label: string; hint: string } & ButtonProps & ForcedState) {
  return (
    <StateRow label={label} hint={hint}>
      {buttonVariants.map(({ variant, text }) => (
        <Button key={variant} variant={variant} {...props}>{text}</Button>
      ))}
    </StateRow>
  )
}

export function ButtonGallery() {
  return (
    <>
      <ShowcaseSection title="变体与尺寸" description="四种意图各有两个尺寸。尺寸只改变高度与内边距，文字与图标的比例保持一致。">
        <GalleryPreview id="fe.button-variants" title="按钮变体与尺寸">
          <Stack>
            <ComponentGallery columns={4}>
              {(['md', 'sm'] as const).flatMap(size => buttonVariants.map(({ variant, text, hint }) => (
                <GalleryCell key={variant + size} label={`variant="${variant}" · size="${size}"`} hint={hint}>
                  <Button variant={variant} size={size}>{text}</Button>
                </GalleryCell>
              )))}
            </ComponentGallery>
            <ComponentGallery columns={3}>
              <GalleryCell label="分段按钮" hint="ac-ButtonGroup + aria-pressed">
                <div className="ac-ButtonGroup" role="group" aria-label="Release view">
                  <Button size="sm" aria-pressed={false}>Draft</Button>
                  <Button size="sm" aria-pressed>Review</Button>
                  <Button size="sm" aria-pressed={false}>Published</Button>
                </div>
              </GalleryCell>
              <GalleryCell label="loading + loadingLabel" hint="忙碌时禁用重复提交，宽度保持不变">
                <Button variant="primary" loading loadingLabel="Publishing">Publish</Button>
              </GalleryCell>
              <GalleryCell label="leadingIcon / trailingIcon" hint="图标是装饰，操作名称写在文字里">
                <Button leadingIcon={icons.check} trailingIcon={icons.link}>Copy link</Button>
              </GalleryCell>
              <GalleryCell label="disabled" hint="不可用时不再响应悬停与按下">
                <Button variant="primary" disabled>Publish</Button>
              </GalleryCell>
              <GalleryCell label='variant="primary" tone="accent"' hint="品牌强调色的主操作；不写 tone 仍是黑白">
                <Inline>
                  <Button variant="primary" tone="accent">开始收音</Button>
                  <Button variant="primary">Publish</Button>
                </Inline>
              </GalleryCell>
              <GalleryCell label='variant="soft" tone="warning"' hint="琥珀色柔底，用于锁定等状态操作">
                <Inline>
                  <Button variant="soft" tone="warning">锁定</Button>
                  <Button variant="soft" tone="accent">重播</Button>
                  <Button variant="soft" tone="neutral">停播</Button>
                </Inline>
              </GalleryCell>
              <GalleryCell label="对话框底部" hint="主要操作放在末尾">
                <Surface><Stack gap="snug">
                  <p className="ac-BatchA-note">Changes become visible to everyone in this workspace.</p>
                  <ActionBar>
                    <Button variant="ghost">Discard</Button>
                    <Button variant="primary">Publish</Button>
                  </ActionBar>
                </Stack></Surface>
              </GalleryCell>
              <GalleryCell label="危险操作确认" hint="破坏性操作与取消并排">
                <ActionBar>
                  <Button variant="secondary">Cancel</Button>
                  <Button variant="danger">Delete</Button>
                </ActionBar>
              </GalleryCell>
            </ComponentGallery>
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态矩阵" description="悬停、按下与聚焦用 data-state 静态渲染，不需要把指针移上去。禁用、忙碌与按下状态使用真实属性。">
        <GalleryPreview id="fe.button-states" title="按钮状态矩阵">
          <Stack>
            <ButtonRow label="default" hint="无附加属性" />
            <ButtonRow label="hover" hint='data-state="hover"' data-state="hover" />
            <ButtonRow label="active" hint='data-state="active"' data-state="active" />
            <ButtonRow label="focus" hint='data-state="focus"' data-state="focus" />
            <ButtonRow label="disabled" hint="disabled" disabled />
            <ButtonRow label="loading" hint="loading + loadingLabel" loading loadingLabel="Publishing" />
            <ButtonRow label="pressed" hint='aria-pressed="true"' aria-pressed />
            <ButtonRow label="pressed + hover" hint='aria-pressed + data-state="hover"' aria-pressed data-state="hover" />
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* -------------------------------------------------------------- icon button */

const iconVariants = [
  { variant: 'ghost', hint: '放在已有表面上，不画边框' },
  { variant: 'secondary', hint: '独立出现时保留控件边界' },
] as const

function IconRow({ label, hint, ...props }: {
  label: string; hint: string
} & Omit<IconButtonProps, 'aria-label' | 'icon'> & ForcedState) {
  return (
    <StateRow label={label} hint={hint}>
      {iconVariants.map(({ variant }) => (
        <IconButton key={variant} {...props} variant={variant} aria-label={'Pin note · ' + variant} icon={icons.pin} />
      ))}
    </StateRow>
  )
}

export function IconButtonGallery() {
  return (
    <>
      <ShowcaseSection title="变体与尺寸" description="图形尺寸与点击区域分开控制：size 缩小图形与可见框，命中区域始终不小于 sys.size.hitTarget。">
        <GalleryPreview id="fe.icon-button-variants" title="图标按钮变体与尺寸">
          <Stack>
            <ComponentGallery columns={4}>
              {(['md', 'sm'] as const).flatMap(size => iconVariants.map(({ variant, hint }) => (
                <GalleryCell key={variant + size} label={`variant="${variant}" · size="${size}"`} hint={hint}>
                  <IconButton variant={variant} size={size} aria-label={'Pin note · ' + variant + size} icon={icons.pin} />
                </GalleryCell>
              )))}
            </ComponentGallery>
            <ComponentGallery columns={3}>
              <GalleryCell label="pressed" hint="切换操作保持同一个名称">
                <Inline>
                  <IconButton aria-label="Pin note" icon={icons.pin} pressed={false} />
                  <IconButton aria-label="Pin note" icon={icons.pin} pressed />
                </Inline>
              </GalleryCell>
              <GalleryCell label="disabled" hint="不可用时不再响应悬停">
                <IconButton aria-label="Archive note" variant="secondary" icon={icons.archive} disabled />
              </GalleryCell>
              <GalleryCell label="工具栏" hint="图标按钮与文字按钮共用一行">
                <Inline>
                  <IconButton aria-label="Search notes" icon={icons.search} />
                  <IconButton aria-label="Pin note" icon={icons.pin} pressed />
                  <IconButton aria-label="Copy link" variant="secondary" icon={icons.link} />
                  <Button variant="primary">Publish</Button>
                </Inline>
              </GalleryCell>
            </ComponentGallery>
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态矩阵" description="悬停、按下与聚焦用 data-state 静态渲染。按下状态由受控的 pressed 属性给出，屏幕阅读器会另外报告。">
        <GalleryPreview id="fe.icon-button-states" title="图标按钮状态矩阵">
          <Stack>
            <IconRow label="default" hint="无附加属性" />
            <IconRow label="hover" hint='data-state="hover"' data-state="hover" />
            <IconRow label="active" hint='data-state="active"' data-state="active" />
            <IconRow label="focus" hint='data-state="focus"' data-state="focus" />
            <IconRow label="disabled" hint="disabled" disabled />
            <IconRow label="pressed" hint="pressed" pressed />
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ------------------------------------------------------------------- field */

function FieldRow({ label, hint, ...props }: { label: string; hint: string } & TextInputProps & ForcedState) {
  return (
    <StateRow label={label} hint={hint}>
      <Field label="Workspace name">
        <TextInput name="workspace" defaultValue="ancrel" {...props} />
      </Field>
      <Field label="Workspace name (sm)">
        <TextInput name="workspace-sm" size="sm" defaultValue="ancrel" {...props} />
      </Field>
    </StateRow>
  )
}

export function FieldGallery() {
  return (
    <>
      <ShowcaseSection title="组合方式" description="Field 负责标签、说明与校验消息，控件可以是 TextInput、Select 或 Checkbox。点击标签即可聚焦或激活控件。">
        <GalleryPreview id="fe.field-variants" title="字段组合方式">
          <ComponentGallery columns={2}>
            <GalleryCell label="标签与说明" hint="description 解释输入格式">
              <Field label="Project name" description="Shown in the sidebar and in build logs.">
                <TextInput name="project" defaultValue="Atlas" />
              </Field>
            </GalleryCell>
            <GalleryCell label="required" hint="显示必填标记并启用原生校验">
              <Field label="Project slug" description="Lowercase letters, digits and dashes." required>
                <TextInput name="slug" placeholder="atlas" />
              </Field>
            </GalleryCell>
            <GalleryCell label="error" hint="错误与说明同时关联到控件">
              <Field label="Project slug (invalid)" description="Lowercase letters, digits and dashes." error="Start with a letter.">
                <TextInput name="slug-invalid" defaultValue="1atlas" />
              </Field>
            </GalleryCell>
            <GalleryCell label="leading / trailing" hint="放置单位、路径前缀或扩展名">
              <Field label="Site address" description="The address other people use to reach the site.">
                <TextInput name="site" defaultValue="docs" leading={<span aria-hidden="true">https://</span>}
                  trailing={<span aria-hidden="true">.ancrel.dev</span>} />
              </Field>
            </GalleryCell>
            <GalleryCell label='size="sm"' hint="与同一行的小号按钮对齐">
              <Field label="Branch" description="The branch this environment follows.">
                <TextInput name="branch" size="sm" defaultValue="main" />
              </Field>
            </GalleryCell>
            <GalleryCell label="disabled" hint="标签与说明保持可读">
              <Field label="Region (locked)" description="Set by the workspace owner.">
                <TextInput name="region" defaultValue="eu-central-1" disabled />
              </Field>
            </GalleryCell>
            <GalleryCell label="Select 作为控件" hint="同一个 Field 换成选择框">
              <Field label="Visibility" description="Who can open this project.">
                <Select name="visibility" defaultValue="team" options={[
                  { value: 'private', label: 'Private' },
                  { value: 'team', label: 'Team' },
                  { value: 'public', label: 'Public' },
                ]} />
              </Field>
            </GalleryCell>
            <GalleryCell label="Checkbox 作为控件" hint="字段标签与复选框关联">
              <Field label="Require review" description="Every change needs one approval before it ships.">
                <Checkbox name="review" defaultChecked />
              </Field>
            </GalleryCell>
          </ComponentGallery>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态矩阵" description="聚焦用 data-state 静态渲染在原生输入框上，外框通过 :has() 读取它。校验失败与禁用使用真实的 error 与 disabled。">
        <GalleryPreview id="fe.field-states" title="字段状态矩阵">
          <FieldGroup>
            <FieldRow label="default" hint="无附加属性" />
            <FieldRow label="focus" hint='data-state="focus"' data-state="focus" />
            <FieldRow label="invalid" hint="invalid" invalid />
            <FieldRow label="invalid + focus" hint='invalid + data-state="focus"' invalid data-state="focus" />
            <FieldRow label="disabled" hint="disabled" disabled />
          </FieldGroup>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ------------------------------------------------------------------ select */

const paperOptions = [
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'Letter' },
  { value: 'legal', label: 'Legal', disabled: true },
]

function SelectRow({ label, hint, ...props }: { label: string; hint: string } & SelectProps & ForcedState) {
  const slug = label.replace(/[^a-z]+/gi, '-')
  return (
    <StateRow label={label} hint={hint}>
      <Field label={'Paper size · ' + label}>
        <Select name={'paper-' + slug} defaultValue="a4" options={paperOptions} {...props} />
      </Field>
      <Field label={'Paper size · ' + label + ' (sm)'}>
        <Select name={'paper-' + slug + '-sm'} size="sm" defaultValue="a4" options={paperOptions} {...props} />
      </Field>
    </StateRow>
  )
}

export function SelectGallery() {
  return (
    <>
      <ShowcaseSection title="选项与尺寸" description="选项结构简单时传入 options，需要分组时传入原生选项子节点。提示占用空字符串值，选择后不再出现在列表中。">
        <GalleryPreview id="fe.select-variants" title="选择框选项与尺寸">
          <ComponentGallery columns={3}>
            <GalleryCell label="options + placeholder" hint="提示占用空值，required 时触发原生校验">
              <Field label="Paper size" required>
                <Select name="paper" placeholder="Choose a size" options={paperOptions} />
              </Field>
            </GalleryCell>
            <GalleryCell label="options + defaultValue" hint="不需要提示时直接给出初始值">
              <Field label="Paper size (preselected)">
                <Select name="paper-preselected" defaultValue="letter" options={paperOptions} />
              </Field>
            </GalleryCell>
            <GalleryCell label='size="sm"' hint="与同一行的小号按钮对齐">
              <Field label="Paper size (sm)">
                <Select name="paper-sm" size="sm" defaultValue="a4" options={paperOptions} />
              </Field>
            </GalleryCell>
            <GalleryCell label="分组选项" hint="原生 optgroup 子节点">
              <Field label="Paper tray">
                <Select name="tray" defaultValue="tray-2">
                  <optgroup label="Main unit">
                    <option value="tray-1">Tray 1 · 250 sheets</option>
                    <option value="tray-2">Tray 2 · 500 sheets</option>
                  </optgroup>
                  <optgroup label="Optional feeder">
                    <option value="tray-3">Tray 3 · 1,000 sheets</option>
                  </optgroup>
                </Select>
              </Field>
            </GalleryCell>
            <GalleryCell label="禁用选项" hint="不可选的选项仍可被读屏软件读到">
              <Field label="Paper size (stock)" description="Legal is out of stock.">
                <Select name="paper-stock" defaultValue="a4" options={paperOptions} />
              </Field>
            </GalleryCell>
            <GalleryCell label="筛选栏里" hint="与按钮同行时高度与字号一致">
              <Inline>
                <Button size="sm" variant="secondary">Reset</Button>
                <Select size="sm" aria-label="Region filter" defaultValue="eu" options={[
                  { value: 'eu', label: 'Europe' },
                  { value: 'us', label: 'United States' },
                  { value: 'ap', label: 'Asia Pacific' },
                ]} />
              </Inline>
            </GalleryCell>
          </ComponentGallery>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态矩阵" description="聚焦用 data-state 静态渲染。校验失败用真实的 invalid，禁用用真实的 disabled。">
        <GalleryPreview id="fe.select-states" title="选择框状态矩阵">
          <FieldGroup>
            <SelectRow label="default" hint="无附加属性" />
            <SelectRow label="focus" hint='data-state="focus"' data-state="focus" />
            <SelectRow label="invalid" hint="invalid" invalid />
            <SelectRow label="invalid + focus" hint='invalid + data-state="focus"' invalid data-state="focus" />
            <SelectRow label="disabled" hint="disabled" disabled />
          </FieldGroup>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ---------------------------------------------------------------- checkbox */

const checkStates: { checked: boolean | 'mixed'; text: string }[] = [
  { checked: false, text: 'unchecked' },
  { checked: true, text: 'checked' },
  { checked: 'mixed', text: 'mixed' },
]

function CheckboxRow({ label, hint, state, invalid, disabled }: {
  label: string; hint: string; state?: ForcedState; invalid?: boolean; disabled?: boolean
}) {
  return (
    <StateRow label={label} hint={hint}>
      {checkStates.map(({ checked, text }) => (
        <Checkbox key={text} checked={checked} aria-label={label + ' · ' + text}
          aria-invalid={invalid || undefined} disabled={disabled} {...state} />
      ))}
    </StateRow>
  )
}

export function CheckboxGallery() {
  return (
    <>
      <ShowcaseSection title="状态与标签" description="复选框保留原生控件，只重设尺寸与焦点环。mixed 表示一组里只有部分被选中，由调用方从选中集合计算。">
        <GalleryPreview id="fe.checkbox-variants" title="复选框状态与标签">
          <ComponentGallery columns={3}>
            <GalleryCell label="未选中" hint="label 扩大可点击区域">
              <Checkbox label="Include page numbers" />
            </GalleryCell>
            <GalleryCell label="已选中" hint="defaultChecked 由浏览器保存后续选择">
              <Checkbox label="Include page numbers" defaultChecked />
            </GalleryCell>
            <GalleryCell label='checked="mixed"' hint="部分选中，激活后变为全部选中">
              <Checkbox label="Select all files" checked="mixed" />
            </GalleryCell>
            <GalleryCell label="禁用（已选中）" hint="标签不再激活控件">
              <Checkbox label="Include cover page" defaultChecked disabled />
            </GalleryCell>
            <GalleryCell label="禁用（未选中）" hint="仍可被读屏软件读到">
              <Checkbox label="Include appendix" disabled />
            </GalleryCell>
            <GalleryCell label="校验失败" hint="Field 的 error 关联到控件">
              <Field label="Terms" error="Accept the terms to continue.">
                <Checkbox name="terms" />
              </Field>
            </GalleryCell>
            <GalleryCell label='shape="square"（默认）' hint="圆角跟随 --ac-sys-checkbox-radius">
              <Checkbox label="Weekly digest" shape="square" defaultChecked />
            </GalleryCell>
            <GalleryCell label='shape="circle"' hint="任务行与设置行的圆形勾选">
              <Checkbox label="Weekly digest" shape="circle" defaultChecked />
            </GalleryCell>
            <GalleryCell label="只有 aria-label" hint="没有可见标签时提供朗读名称">
              <Checkbox aria-label="Select Release notes" checked />
            </GalleryCell>
            <GalleryCell label="表格里的汇总控件" hint="由选中集合计算汇总状态">
              <Inline>
                <Checkbox aria-label="Select all files (mixed)" checked="mixed" />
                <span className="ac-BatchA-note">1 of 3 files selected</span>
              </Inline>
            </GalleryCell>
          </ComponentGallery>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态矩阵" description="聚焦用 data-state 静态渲染。校验失败与禁用使用真实的 aria-invalid 与 disabled。">
        <GalleryPreview id="fe.checkbox-states" title="复选框状态矩阵">
          <Stack>
            <CheckboxRow label="default" hint="无附加属性" />
            <CheckboxRow label="focus" hint='data-state="focus"' state={{ 'data-state': 'focus' }} />
            <CheckboxRow label="invalid" hint='aria-invalid="true"' invalid />
            <CheckboxRow label="invalid + focus" hint='aria-invalid + data-state="focus"' invalid state={{ 'data-state': 'focus' }} />
            <CheckboxRow label="disabled" hint="disabled" disabled />
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ------------------------------------------------------------------- badge */

const badgeTones: { tone: Tone; text: string; hint: string }[] = [
  { tone: 'neutral', text: 'Markdown', hint: '中性的分类' },
  { tone: 'accent', text: 'Internal', hint: '与产品强调色一致' },
  { tone: 'success', text: 'Public', hint: '正向的可见范围' },
  { tone: 'warning', text: 'Draft', hint: '需要留意' },
  { tone: 'danger', text: 'Blocked', hint: '被阻止' },
  { tone: 'info', text: 'Beta', hint: '补充信息' },
]

export function BadgeGallery() {
  return (
    <>
      <ShowcaseSection title="色调与样式" description="六种色调各有 soft 与 outline 两种样式。分类名称始终写成可见文字，颜色只作辅助。">
        <GalleryPreview id="fe.badge-variants" title="标签色调与样式">
          <ComponentGallery columns={4}>
            {(['soft', 'outline'] as const).flatMap(variant => badgeTones.map(({ tone, text, hint }) => (
              <GalleryCell key={tone + variant} label={`tone="${tone}" · variant="${variant}"`} hint={hint}>
                <Badge tone={tone} variant={variant}>{text}</Badge>
              </GalleryCell>
            )))}
            <GalleryCell label="长标签" hint="过长时在标签内换行">
              <Badge tone="info">Reviewed by the release team</Badge>
            </GalleryCell>
            <GalleryCell label="与状态标签并排" hint="分类与状态是两种信息">
              <Inline>
                <Badge variant="outline">Markdown</Badge>
                <StatusBadge status="success" label="Passed" />
              </Inline>
            </GalleryCell>
          </ComponentGallery>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态与表面" description="标签本身不是控件；需要触发筛选时改用带明确操作名称的按钮。outline 会透出所在表面的背景。">
        <GalleryPreview id="fe.badge-states" title="标签状态与表面">
          <Stack>
            <StateRow label="default" hint="无附加属性">
              <Badge tone="accent">Internal</Badge>
              <Badge tone="accent" variant="outline">Internal</Badge>
              <Badge tone="neutral">Markdown</Badge>
              <Badge tone="neutral" variant="outline">Markdown</Badge>
            </StateRow>
            <StateRow label="focus" hint='data-state="focus"'>
              <Badge tone="accent" data-state="focus">Internal</Badge>
              <Badge tone="accent" variant="outline" data-state="focus">Internal</Badge>
              <Badge tone="neutral" data-state="focus">Markdown</Badge>
              <Badge tone="neutral" variant="outline" data-state="focus">Markdown</Badge>
            </StateRow>
            <StateRow label="surface.panel" hint="outline 透出面板背景">
              <Surface as="span" radius="md"><Inline as="span">
                <Badge tone="accent" variant="outline">Internal</Badge>
                <Badge tone="neutral" variant="outline">Markdown</Badge>
              </Inline></Surface>
            </StateRow>
            <StateRow label="surface.raised" hint="抬升表面上色彩更亮">
              <Surface as="span" radius="md" style={{ backgroundColor: cssVar('sys.surface.raised') }}><Inline as="span">
                <Badge tone="accent" variant="outline">Internal</Badge>
                <Badge tone="neutral" variant="outline">Markdown</Badge>
              </Inline></Surface>
            </StateRow>
            <StateRow label="surface.sunken" hint="凹陷表面上仍保持可读">
              <Surface as="span" radius="md" tone="sunken"><Inline as="span">
                <Badge tone="accent" variant="outline">Internal</Badge>
                <Badge tone="neutral" variant="outline">Markdown</Badge>
              </Inline></Surface>
            </StateRow>
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ------------------------------------------------------------ status badge */

const statusRows: { status: Status; check: string; label: string; detail: string; glyph: string }[] = [
  { status: 'success', check: 'Spelling', label: 'Passed', detail: '0 issues', glyph: '对勾' },
  { status: 'warning', check: 'Images', label: 'Needs review', detail: '2 without alt text', glyph: '三角叹号' },
  { status: 'danger', check: 'Links', label: 'Failed', detail: '3 broken links', glyph: '叉号' },
  { status: 'info', check: 'Index', label: 'In progress', detail: '1,204 of 2,000 pages', glyph: '圆圈信息符号' },
  { status: 'neutral', check: 'Preview', label: 'Waiting', detail: 'Queued', glyph: '圆点' },
]

const statusIcons: Record<Status, ReactNode> = {
  success: icons.check,
  warning: icons.warning,
  danger: icons.cross,
  info: icons.info,
  neutral: (
    <svg viewBox="0 0 16 16" fill="currentColor" focusable="false">
      <circle cx="8" cy="8" r="3" />
    </svg>
  ),
}

export function StatusBadgeGallery() {
  return (
    <>
      <ShowcaseSection title="五种状态" description="每个状态都有自己的图形与可见标签。灰阶或强制颜色下，形状与文字仍然能区分状态。">
        <GalleryPreview id="fe.status-badge-variants" title="状态标签的五种状态">
          <Stack>
            <Table aria-label="Release checks">
              <TableHeader>
                <TableRow>
                  <TableHead>Check</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {statusRows.map(({ status, check, label, detail }) => (
                  <TableRow key={status}>
                    <TableHead scope="row">{check}</TableHead>
                    <TableCell><StatusBadge status={status} label={label} /></TableCell>
                    <TableCell>{detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ComponentGallery columns={3}>
              <GalleryCell label="自定义图形" hint="保留可辨认的轮廓">
                <StatusBadge status="warning" label="Needs review" icon={icons.warning} />
              </GalleryCell>
              <GalleryCell label="长标签" hint="标签与图形仍读作一个整体">
                <StatusBadge status="info" label="Waiting for the index to finish" />
              </GalleryCell>
              <GalleryCell label="与分类标签并排" hint="状态与分类是两种信息">
                <Inline>
                  <Badge variant="outline">Markdown</Badge>
                  <StatusBadge status="success" label="Passed" />
                </Inline>
              </GalleryCell>
            </ComponentGallery>
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="状态矩阵" description="每一行是一种状态：默认图形、聚焦时的焦点环，以及用 icon 覆盖的同轮廓图形。">
        <GalleryPreview id="fe.status-badge-states" title="状态标签状态矩阵">
          <Stack>
            {statusRows.map(({ status, label, glyph }) => (
              <StateRow key={status} label={status} hint={glyph}>
                <StatusBadge status={status} label={label} />
                <StatusBadge status={status} label={label} data-state="focus" />
                <StatusBadge status={status} label={label} icon={statusIcons[status]} />
              </StateRow>
            ))}
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ------------------------------------------------------------------ tokens */

function TokenValue({ path }: { path: SysTokenPath }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [value, setValue] = useState('')
  useEffect(() => {
    const node = ref.current!
    const update = () => setValue(getComputedStyle(node).getPropertyValue(cssVar(path).slice(4, -1)).trim())
    const observer = new MutationObserver(update)
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      observer.observe(parent, { attributeFilter: ['data-theme', 'data-density'] })
    }
    update()
    return () => observer.disconnect()
  }, [path])
  return <span ref={ref} className="ac-BatchA-tokenValue">{value}</span>
}

function TokenCell({ path, kind }: { path: SysTokenPath; kind: 'surface' | 'border' | 'radius' | 'elevation' }) {
  const style = kind === 'surface' ? { backgroundColor: cssVar(path) }
    : kind === 'border' ? { borderColor: cssVar(path) }
    : kind === 'radius' ? { borderRadius: cssVar(path) }
    : { boxShadow: cssVar(path) }
  return (
    <GalleryCell label={path} hint={<TokenValue path={path} />}>
      <span className="ac-BatchA-swatch" data-kind={kind} style={style} />
    </GalleryCell>
  )
}

const surfaces: SysTokenPath[] = [
  'sys.surface.canvas', 'sys.surface.chrome', 'sys.surface.panel',
  'sys.surface.raised', 'sys.surface.overlay', 'sys.surface.sunken',
]
const borders: SysTokenPath[] = ['sys.border.hairline', 'sys.border.subtle', 'sys.border.default', 'sys.border.control']
const radii: SysTokenPath[] = ['sys.radius.sm', 'sys.radius.md', 'sys.radius.lg', 'sys.radius.xl', 'sys.radius.pill']
const elevations: SysTokenPath[] = ['sys.elevation.raised', 'sys.elevation.card', 'sys.elevation.overlay']
const statusTones: { name: string; fg: SysTokenPath; bg: SysTokenPath; border: SysTokenPath }[] = [
  { name: 'success', fg: 'sys.status.success.fg', bg: 'sys.status.success.bg', border: 'sys.status.success.border' },
  { name: 'warning', fg: 'sys.status.warning.fg', bg: 'sys.status.warning.bg', border: 'sys.status.warning.border' },
  { name: 'danger', fg: 'sys.status.danger.fg', bg: 'sys.status.danger.bg', border: 'sys.status.danger.border' },
  { name: 'info', fg: 'sys.status.info.fg', bg: 'sys.status.info.bg', border: 'sys.status.info.border' },
]
const inks: { path: SysTokenPath; text: string }[] = [
  { path: 'sys.ink.primary', text: '主要文字' },
  { path: 'sys.ink.secondary', text: '次要文字' },
  { path: 'sys.ink.muted', text: '弱化文字' },
  { path: 'sys.ink.disabled', text: '禁用文字' },
]
const typeScale: { size: SysTokenPath; lineHeight: SysTokenPath; weight: SysTokenPath; mono?: boolean; text: string }[] = [
  { size: 'sys.type.heading.1.size', lineHeight: 'sys.type.heading.1.lineHeight', weight: 'sys.type.heading.1.weight', text: '构建日志与版本记录' },
  { size: 'sys.type.heading.2.size', lineHeight: 'sys.type.heading.2.lineHeight', weight: 'sys.type.heading.2.weight', text: 'Build notes and release history' },
  { size: 'sys.type.heading.3.size', lineHeight: 'sys.type.heading.3.lineHeight', weight: 'sys.type.heading.3.weight', text: 'Release 0.4.3 · 39 checks' },
  { size: 'sys.type.body.size', lineHeight: 'sys.type.body.lineHeight', weight: 'sys.type.body.weight', text: '正文用于说明与叙述，行高跟随密度。' },
  { size: 'sys.type.label.size', lineHeight: 'sys.type.label.lineHeight', weight: 'sys.type.label.weight', text: 'Label · 表单标签与按钮文字' },
  { size: 'sys.type.ui.size', lineHeight: 'sys.type.ui.lineHeight', weight: 'sys.type.ui.weight', text: 'UI · 控件内的文字' },
  { size: 'sys.type.meta.size', lineHeight: 'sys.type.meta.lineHeight', weight: 'sys.type.meta.weight', text: 'Meta · 辅助说明与徽章' },
  { size: 'sys.type.code.size', lineHeight: 'sys.type.code.lineHeight', weight: 'sys.type.code.weight', mono: true, text: 'const panel = cssVar(\'sys.surface.panel\')' },
]

export function TokensGallery() {
  return (
    <>
      <ShowcaseSection title="表面、边框、圆角与阴影" description="六个表面从画布到凹陷依次排列，容器与控件使用不同的边框令牌。切换舞台上方的外观或密度，色块与数值会一起更新。">
        <GalleryPreview id="fe.tokens-surfaces" title="表面、边框、圆角与阴影">
          <Stack>
            <ComponentGallery columns={3}>
              {surfaces.map(path => <TokenCell key={path} path={path} kind="surface" />)}
            </ComponentGallery>
            <ComponentGallery columns={4}>
              {borders.map(path => <TokenCell key={path} path={path} kind="border" />)}
            </ComponentGallery>
            <ComponentGallery>
              {radii.map(path => <TokenCell key={path} path={path} kind="radius" />)}
            </ComponentGallery>
            <ComponentGallery columns={3}>
              {elevations.map(path => <TokenCell key={path} path={path} kind="elevation" />)}
            </ComponentGallery>
            <ComponentGallery columns={4}>
              {statusTones.map(({ name, fg, bg, border }) => (
                <GalleryCell key={name} label={'sys.status.' + name} hint="前景、底色与边界">
                  <span className="ac-BatchA-chip" style={{ color: cssVar(fg), backgroundColor: cssVar(bg), borderColor: cssVar(border) }}>
                    {name}
                  </span>
                </GalleryCell>
              ))}
            </ComponentGallery>
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
      <ShowcaseSection title="文字与排版" description="排版令牌只给出字号、行高与字重，颜色来自 ink 阶梯。数字列使用等宽数字特性。">
        <GalleryPreview id="fe.tokens-type" title="文字与排版">
          <Stack>
            {typeScale.map(({ size, lineHeight, weight, mono, text }) => (
              <StateRow key={size} label={size} hint={<TokenValue path={size} />}>
                <p className="ac-BatchA-sample" lang={/[㐀-鿿]/.test(text) ? 'zh-Hans' : 'en'}
                  style={{
                    fontSize: cssVar(size),
                    lineHeight: cssVar(lineHeight),
                    fontWeight: cssVar(weight),
                    fontFamily: mono ? cssVar('sys.type.family.mono') : cssVar('sys.type.family.sans'),
                  }}>{text}</p>
              </StateRow>
            ))}
            {inks.map(({ path, text }) => (
              <StateRow key={path} label={path} hint={<TokenValue path={path} />}>
                <p className="ac-BatchA-sample" lang="zh-Hans" style={{ color: cssVar(path), fontSize: cssVar('sys.type.body.size') }}>{text}</p>
              </StateRow>
            ))}
            <StateRow label="sys.type.numeric" hint={<TokenValue path="sys.type.numeric" />}>
              <Table aria-label="Tabular numerals">
                <TableHeader><TableRow><TableHead>Run</TableHead><TableHead numeric>Elapsed</TableHead></TableRow></TableHeader>
                <TableBody>{['00:11:17', '00:28:49'].map((time, index) => (
                  <TableRow key={time}><TableCell>Build {index + 1}</TableCell><TableCell numeric>{time}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            </StateRow>
          </Stack>
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}

/* ---------------------------------------------------------------- registry */

export const batchAGalleries: Record<string, ComponentType> = {
  'fe.button': ButtonGallery,
  'fe.icon-button': IconButtonGallery,
  'fe.field': FieldGallery,
  'fe.select': SelectGallery,
  'fe.checkbox': CheckboxGallery,
  'fe.badge': BadgeGallery,
  'fe.status-badge': StatusBadgeGallery,
  'fe.tokens': TokensGallery,
}
