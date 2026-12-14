'use client'

import { Button, ChipBar } from '@ancrel/ui'
import { useState } from 'react'
import { Sample as Sheet } from '../playground/samples/bottom-sheet'
import { Sample as Chips } from '../playground/samples/chip-bar'
import { Sample as Composer } from '../playground/samples/chat-composer'
import { Sample as Shell } from '../playground/samples/workspace-shell'
import { ComponentGallery, GalleryCell, ShowcaseSection, ShowcaseStage } from '../stage'
import './responsive.css'

export function BottomSheetGallery() {
  return <ShowcaseSection title="对照资料与确认操作" description="打开半屏面板后试着点按页面，再比较模态面板的焦点范围。">
    <ShowcaseStage id="fe.bottom-sheet.modes" layout="wide" playground={false}>
      <ComponentGallery columns={2}>
        <GalleryCell label="modal=false · half" hint="对照正文时保留面板">
          <Sheet open={false} modal={false} defaultDetent="half" title="Compare checks" />
        </GalleryCell>
        <GalleryCell label="modal · full" hint="先完成当前任务">
          <Sheet open={false} modal defaultDetent="full" title="Review all checks" />
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function ChipBarGallery() {
  const [files, setFiles] = useState(['config.ts', 'index.ts', 'notes.md'])
  return <ShowcaseSection title="多选与移除" description="第一行允许同时选择多个状态，第二行的每个按钮都能移除一个文件。">
    <ShowcaseStage id="fe.chip-bar.actions" layout="wide" playground={false}>
      <ComponentGallery columns={1}>
        <GalleryCell label="按状态筛选"><Chips aria-label="Run status" /></GalleryCell>
        <GalleryCell label="待审文件">
          <ChipBar aria-label="Review files">
            {files.map(file => <Button key={file} onClick={() => setFiles(files.filter(item => item !== file))}>{file} ×</Button>)}
            <Button variant="ghost" disabled={files.length === 3}
              onClick={() => setFiles(['config.ts', 'index.ts', 'notes.md'])}>Reset</Button>
          </ChipBar>
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function Presets() {
  return <ShowcaseSection title="保留主区的三种布局" description="打开 Browse 或 Review，再返回检查选择和草稿。">
    {(['workbench', 'studio', 'editorial'] as const).map(layout =>
      <ShowcaseStage key={layout} id={'fe.workspace-shell.' + layout} title={layout} layout="wide" playground={false}>
        <div className="ac-preset-example"><Shell inspector narrowLayout={layout} /></div>
      </ShowcaseStage>)}
  </ShowcaseSection>
}

export function ReviewComposer() {
  return <ShowcaseSection title="审阅变更与选择模型" description="输入草稿后打开审阅面板。确认只更新示例中的状态。">
    <ShowcaseStage id="fe.chat-composer.review" layout="wide" playground={false}>
      <Composer compact={false} />
    </ShowcaseStage>
  </ShowcaseSection>
}
