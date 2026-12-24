'use client'

import { Stack } from '@ancrel/ui'
import { GalleryPreview, ShowcaseSection } from '../stage'
import WorkDispatchApp from '../../../../examples/fe.work-dispatch-tree/App'
import CollapsibleSplitApp from '../../../../examples/fe.collapsible-split/App'
import RegionOverlayApp from '../../../../examples/fe.region-overlay/App'
import ScopePolicyApp from '../../../../examples/fe.scope-policy-matrix/App'

export function WorkDispatchTreeGallery() {
  return (
    <ShowcaseSection
      title="紧凑侧栏与宽屏追踪"
      description="同一份调度快照在 330px 侧栏中只显示单行进度，在宽屏追踪面板中展开多跳层级、选中节点详情与分步耗时时间线。"
    >
      <Stack gap="section">
        <GalleryPreview id="fe.work-dispatch-tree.sidebar" title="Compact sidebar · 330px" defaultDensity="compact">
          <WorkDispatchApp initialScenario="sidebar" context="Sidebar" />
        </GalleryPreview>
        <GalleryPreview id="fe.work-dispatch-tree.trace" title="Execution trace workbench">
          <WorkDispatchApp initialScenario="trace" context="Workbench" />
        </GalleryPreview>
      </Stack>
    </ShowcaseSection>
  )
}

export function CollapsibleSplitGallery() {
  return (
    <ShowcaseSection
      title="横向工作台与纵向侧栏"
      description="点击标题栏折叠面板，兄弟面板自动占满剩余空间；双展开时可拖拽分隔条或用方向键调整，并记住提交后的比例。"
    >
      <Stack gap="section">
        <GalleryPreview id="fe.collapsible-split.workbench" title="Horizontal workbench · persisted">
          <CollapsibleSplitApp initialScenario="workbench" context="Workbench" />
        </GalleryPreview>
        <GalleryPreview id="fe.collapsible-split.sidebar" title="Vertical sidebar · 330px" defaultDensity="compact">
          <CollapsibleSplitApp initialScenario="sidebar" context="Sidebar" />
        </GalleryPreview>
      </Stack>
    </ShowcaseSection>
  )
}

export function ScopePolicyMatrixGallery() {
  return (
    <ShowcaseSection
      title="详细矩阵与紧凑清单"
      description="详细形态展示层级作用域、有效档位与覆盖来源，并附带近期事件的策略解析预览；紧凑形态把同一棵作用域树收进 330px 面板。"
    >
      <Stack gap="section">
        <GalleryPreview id="fe.scope-policy-matrix.workbench" title="Detailed matrix and resolution preview">
          <ScopePolicyApp initialScenario="workbench" context="Workbench" />
        </GalleryPreview>
        <GalleryPreview id="fe.scope-policy-matrix.sidebar" title="Compact sidebar · 330px" defaultDensity="compact">
          <ScopePolicyApp initialScenario="sidebar" context="Sidebar" />
        </GalleryPreview>
      </Stack>
    </ShowcaseSection>
  )
}

export function RegionOverlayGallery() {
  return <ShowcaseSection title="灰度对照">
    <GalleryPreview id="fe.region-overlay.grayscale" defaultDensity="compact">
      <RegionOverlayApp grayscale />
    </GalleryPreview>
  </ShowcaseSection>
}

export const batchEGalleries = {
  'fe.region-overlay': RegionOverlayGallery,
  'fe.work-dispatch-tree': WorkDispatchTreeGallery,
  'fe.collapsible-split': CollapsibleSplitGallery,
  'fe.scope-policy-matrix': ScopePolicyMatrixGallery,
}
