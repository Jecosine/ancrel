'use client'

import { useEffect, useRef, useState, type ComponentType } from 'react'
import {
  Badge, Button, Checkbox, Dialog, Disclosure, Drawer, EmptyState, Field, FocusScope, IconButton,
  LayerStack, LoadingState, Popover, Portal, Select, StatusBadge, Tab, TabList, TabPanel, Tabs,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TextInput, ToastProvider,
  ToastViewport, Tooltip, useDismiss, useToast, type Tone,
} from '@ancrel/ui'
import { ComponentGallery, GalleryCell, ShowcaseSection, ShowcaseStage, StateRow } from '../stage'
import './batch-b.css'

/* ------------------------------------------------------------------ shared data */

interface Panel {
  value: string
  label: string
  body: string
}

const releasePanels: Panel[] = [
  { value: 'summary', label: 'Summary', body: 'Release 0.4.3 is ready to promote.' },
  { value: 'checks', label: 'Checks', body: 'Three checks passed and one is near its budget.' },
  { value: 'artifacts', label: 'Artifacts', body: 'Three artifacts are published with the release.' },
]

const pipelinePanels: Panel[] = [
  { value: 'overview', label: 'Overview', body: 'The pipeline runs eight stages on every push.' },
  { value: 'install', label: 'Install', body: 'Dependencies install from the frozen lockfile.' },
  { value: 'build', label: 'Build', body: 'Four packages build in dependency order.' },
  { value: 'types', label: 'Type check', body: 'Every workspace project type-checks.' },
  { value: 'lint', label: 'Lint', body: 'Script, style and dependency rules run.' },
  { value: 'test', label: 'Tests', body: 'Unit and interaction tests run once, in order.' },
  { value: 'bundle', label: 'Bundle', body: 'The bundle budget is compared with the last release.' },
  { value: 'publish', label: 'Publish', body: 'The registry snapshot is assembled and verified.' },
]

interface Job {
  id: string
  name: string
  status: 'success' | 'info' | 'warning' | 'danger'
  label: string
  files: number
  duration: number
}

const jobs: Job[] = [
  { id: 'build', name: 'Build packages', status: 'success', label: 'Passed', files: 38, duration: 214 },
  { id: 'test', name: 'Unit tests', status: 'success', label: 'Passed', files: 112, duration: 184 },
  { id: 'lint', name: 'Lint and types', status: 'success', label: 'Passed', files: 71, duration: 63 },
  { id: 'docs', name: 'Docs export', status: 'info', label: 'Running', files: 33, duration: 47 },
  { id: 'bundle', name: 'Bundle budget', status: 'danger', label: 'Failed', files: 9, duration: 41 },
]

const history: Job[] = [
  { id: 'h1', name: 'Release 0.4.3', status: 'success', label: 'Published', files: 41, duration: 232 },
  { id: 'h2', name: 'Release 0.4.0', status: 'success', label: 'Published', files: 96, duration: 251 },
  { id: 'h3', name: 'Release 0.3.9', status: 'warning', label: 'Rolled back', files: 18, duration: 177 },
  { id: 'h4', name: 'Release 0.3.8', status: 'success', label: 'Published', files: 64, duration: 199 },
  { id: 'h5', name: 'Release 0.3.7', status: 'success', label: 'Published', files: 27, duration: 168 },
  { id: 'h6', name: 'Release 0.3.6', status: 'danger', label: 'Withdrawn', files: 12, duration: 143 },
  { id: 'h7', name: 'Release 0.3.5', status: 'success', label: 'Published', files: 53, duration: 205 },
  { id: 'h8', name: 'Release 0.3.4', status: 'success', label: 'Published', files: 31, duration: 158 },
  { id: 'h9', name: 'Release 0.3.3', status: 'success', label: 'Published', files: 45, duration: 190 },
  { id: 'h10', name: 'Release 0.3.2', status: 'warning', label: 'Rolled back', files: 22, duration: 171 },
]

/* ------------------------------------------------------------------ small icons */

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8" />
      <path d="M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8" />
    </svg>
  )
}

function PinIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <path d="M5 2.5h6l-1 4 2 2.5H4l2-2.5Z" />
      <path d="M8 9v4.5" />
    </svg>
  )
}

/* ------------------------------------------------------------------ Tabs */

function PanelSet({ panels, label, defaultValue, orientation = 'horizontal', forced, disabledValue }: {
  panels: readonly Panel[]
  label: string
  defaultValue: string
  orientation?: 'horizontal' | 'vertical'
  forced?: { value: string; state: 'hover' | 'focus' }
  disabledValue?: string
}) {
  return (
    <Tabs defaultValue={defaultValue} orientation={orientation}>
      <TabList aria-label={label}>
        {panels.map(panel => (
          <Tab key={panel.value} value={panel.value} disabled={disabledValue === panel.value}
            data-state={forced?.value === panel.value ? forced.state : undefined}>
            {panel.label}
          </Tab>
        ))}
      </TabList>
      {panels.map(panel => (
        <TabPanel key={panel.value} value={panel.value} className="ac-GalleryB-prose">
          {panel.body}
        </TabPanel>
      ))}
    </Tabs>
  )
}

function ControlledTabs() {
  const [value, setValue] = useState('checks')
  return (
    <div className="ac-GalleryB-stack">
      <div className="ac-ButtonGroup" role="group" aria-label="Release view">
        {releasePanels.map(panel => (
          <Button key={panel.value} size="sm" aria-pressed={value === panel.value} onClick={() => setValue(panel.value)}>
            {panel.label}
          </Button>
        ))}
      </div>
      <Tabs value={value} onValueChange={setValue}>
        <TabList aria-label="Release view">
          {releasePanels.map(panel => <Tab key={panel.value} value={panel.value}>{panel.label}</Tab>)}
        </TabList>
        {releasePanels.map(panel => (
          <TabPanel key={panel.value} value={panel.value} className="ac-GalleryB-prose">{panel.body}</TabPanel>
        ))}
      </Tabs>
    </div>
  )
}

export function TabsGallery() {
  return <>
    <ShowcaseSection title="Orientation and overflow"
      description="A horizontal list scrolls inside its own track; a vertical list stacks beside its panel.">
      <ShowcaseStage id="fe.tabs-gallery-orientation" title="Tabs orientation" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label='orientation="horizontal"' hint="Left and right arrows move the tab stop.">
            <PanelSet panels={releasePanels} label="Release view" defaultValue="checks" />
          </GalleryCell>
          <GalleryCell label='orientation="vertical"' hint="Up and down arrows move the tab stop.">
            <PanelSet panels={releasePanels} label="Release view" defaultValue="checks" orientation="vertical" />
          </GalleryCell>
          <GalleryCell label="overflow" hint="A long list scrolls inside the track instead of wrapping.">
            <div className="ac-GalleryB-narrow">
              <PanelSet panels={pipelinePanels} label="Pipeline stages" defaultValue="overview" />
            </div>
          </GalleryCell>
          <GalleryCell label="controlled" hint="A second control drives the same value.">
            <ControlledTabs />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Selection and state matrix"
      description="The selected tab rises as a framed card inside the sunken track and retains its elevated look under keyboard focus.">
      <ShowcaseStage id="fe.tabs-gallery-states" title="Tabs states" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
          <StateRow label="rest" hint="aria-selected on the active tab">
            <PanelSet panels={releasePanels} label="Release view" defaultValue="summary" />
          </StateRow>
          <StateRow label="hover" hint='data-state="hover"'>
            <PanelSet panels={releasePanels} label="Release view" defaultValue="summary"
              forced={{ value: 'checks', state: 'hover' }} />
          </StateRow>
          <StateRow label="focus" hint='data-state="focus"'>
            <PanelSet panels={releasePanels} label="Release view" defaultValue="summary"
              forced={{ value: 'checks', state: 'focus' }} />
          </StateRow>
          <StateRow label="disabled" hint="disabled">
            <PanelSet panels={releasePanels} label="Release view" defaultValue="summary" disabledValue="artifacts" />
          </StateRow>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Disclosure */

function ControlledDisclosure() {
  const [open, setOpen] = useState(false)
  return (
    <div className="ac-GalleryB-stack">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>Toggle the attempt log</Button>
      <Disclosure summary="Migration step failed" open={open} onOpenChange={setOpen}>
        <p className="ac-GalleryB-prose">Three attempts ran before the step was reverted.</p>
      </Disclosure>
    </div>
  )
}

export function DisclosureGallery() {
  return <>
    <ShowcaseSection title="Collapsed, expanded and controlled"
      description="The summary is a native button, so Enter and Space work without any extra wiring.">
      <ShowcaseStage id="fe.disclosure-gallery-open" title="Disclosure open states" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={3}>
          <GalleryCell label="collapsed" hint="The default.">
            <Disclosure summary="Formatting details">
              <p className="ac-GalleryB-prose">Trailing spaces are trimmed and paragraph breaks are kept.</p>
            </Disclosure>
          </GalleryCell>
          <GalleryCell label="defaultOpen" hint="Expanded on the first render.">
            <Disclosure summary="Formatting details" defaultOpen>
              <p className="ac-GalleryB-prose">Trailing spaces are trimmed and paragraph breaks are kept.</p>
            </Disclosure>
          </GalleryCell>
          <GalleryCell label="controlled" hint="open and onOpenChange with a second control.">
            <ControlledDisclosure />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Long summaries and nesting"
      description="A summary that wraps keeps its chevron aligned, and a nested disclosure keeps its own state.">
      <ShowcaseStage id="fe.disclosure-gallery-nesting" title="Disclosure nesting" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label="long summary" hint="The label wraps; the chevron stays on the first line.">
            <Disclosure summary="The release cannot be promoted until the bundle budget check passes on every supported browser">
              <p className="ac-GalleryB-prose">The budget check compares the new bundle with the previous release.</p>
            </Disclosure>
          </GalleryCell>
          <GalleryCell label="nested" hint="Three levels, each with its own state.">
            <Disclosure summary="Release 0.4.3" defaultOpen>
              <Disclosure summary="Checks">
                <Disclosure summary="Bundle budget">
                  <p className="ac-GalleryB-prose">The bundle is at 92% of its budget.</p>
                </Disclosure>
              </Disclosure>
            </Disclosure>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Trigger states"
      description="The trigger draws its own hover and focus ring, so hover it or Tab into the row to read them.">
      <ShowcaseStage id="fe.disclosure-gallery-states" title="Disclosure trigger states" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
          <StateRow label="collapsed" hint="aria-expanded=false">
            <Disclosure summary="Formatting details">
              <p className="ac-GalleryB-prose">Trailing spaces are trimmed.</p>
            </Disclosure>
          </StateRow>
          <StateRow label="expanded" hint="aria-expanded=true">
            <Disclosure summary="Formatting details" defaultOpen>
              <p className="ac-GalleryB-prose">Trailing spaces are trimmed.</p>
            </Disclosure>
          </StateRow>
          <StateRow label="hover" hint="Hover the trigger">
            <Disclosure summary="Formatting details">
              <p className="ac-GalleryB-prose">Trailing spaces are trimmed.</p>
            </Disclosure>
          </StateRow>
          <StateRow label="focus" hint="Tab to the trigger">
            <Disclosure summary="Formatting details">
              <p className="ac-GalleryB-prose">Trailing spaces are trimmed.</p>
            </Disclosure>
          </StateRow>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Table */

function JobTable({ caption, rows = jobs, stickyHeader, sort, selectedId, forced }: {
  caption: string
  rows?: readonly Job[]
  stickyHeader?: boolean
  sort?: 'ascending' | 'descending' | 'none'
  selectedId?: string
  forced?: { id: string; state: 'hover' | 'focus' }
}) {
  return (
    <Table caption={caption} stickyHeader={stickyHeader}>
      <TableHeader>
        <TableRow>
          <TableHead>Job</TableHead>
          <TableHead>Status</TableHead>
          <TableHead numeric>Files</TableHead>
          <TableHead numeric sort={sort}>Duration (s)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(row => (
          <TableRow key={row.id} selected={selectedId === row.id}
            data-state={forced?.id === row.id ? forced.state : undefined}>
            <TableHead scope="row">{row.name}</TableHead>
            <TableCell><StatusBadge status={row.status} label={row.label} /></TableCell>
            <TableCell numeric mono>{row.files}</TableCell>
            <TableCell numeric mono>{row.duration}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function TableGallery() {
  return <>
    <ShowcaseSection title="Column recipes"
      description="Numeric columns align on the right and use tabular figures; a status column pairs a shape with a word.">
      <ShowcaseStage id="fe.table-gallery-columns" title="Table columns" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={1}>
          <GalleryCell label="numeric + mono + status" hint="The default reading of a build table.">
            <div className="ac-GalleryB-fill"><JobTable caption="Build jobs" sort="descending" /></div>
          </GalleryCell>
          <GalleryCell label="stickyHeader" hint="The header stays at the top of its scroll container.">
            <div className="ac-GalleryB-fill ac-GalleryB-scroll" role="region" aria-label="Release history table" tabIndex={0}>
              <JobTable caption="Release history" rows={history} stickyHeader sort="ascending" />
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Row states"
      description="Selection is announced as well as filled, so it never depends on colour alone.">
      <ShowcaseStage id="fe.table-gallery-states" title="Table row states" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
          <StateRow label="rest" hint="no state">
            <div className="ac-GalleryB-fill"><JobTable caption="Build jobs" rows={jobs.slice(0, 3)} /></div>
          </StateRow>
          <StateRow label="hover" hint='data-state="hover"'>
            <div className="ac-GalleryB-fill">
              <JobTable caption="Build jobs" rows={jobs.slice(0, 3)} forced={{ id: 'test', state: 'hover' }} />
            </div>
          </StateRow>
          <StateRow label="focus" hint='data-state="focus"'>
            <div className="ac-GalleryB-fill">
              <JobTable caption="Build jobs" rows={jobs.slice(0, 3)} forced={{ id: 'test', state: 'focus' }} />
            </div>
          </StateRow>
          <StateRow label="selected" hint="selected">
            <div className="ac-GalleryB-fill">
              <JobTable caption="Build jobs" rows={jobs.slice(0, 3)} selectedId="test" />
            </div>
          </StateRow>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Empty and loading inside the table"
      description="A state that keeps the table structure spans the displayed columns instead of replacing the table.">
      <ShowcaseStage id="fe.table-gallery-empty" title="Table empty and loading" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label="empty" hint="EmptyState inside a spanning cell.">
            <div className="ac-GalleryB-fill">
              <Table caption="Build jobs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead numeric>Files</TableHead>
                    <TableHead numeric>Duration (s)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell colSpan={4}>
                      <EmptyState title="No jobs have run yet"
                        description="Queue a build to see its checks here."
                        action={<Button variant="primary">Queue a build</Button>} />
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </GalleryCell>
          <GalleryCell label="loading" hint="LoadingState inside a spanning cell.">
            <div className="ac-GalleryB-fill">
              <Table caption="Build jobs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead numeric>Files</TableHead>
                    <TableHead numeric>Duration (s)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell colSpan={4}><LoadingState label="Loading the build jobs" /></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Dialog */

function StandardConfirm() {
  const [open, setOpen] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Save changes</Button>
    <Dialog open={open} onOpenChange={setOpen} title="Save changes"
      description="Three pages have unsaved edits."
      footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="primary" onClick={() => setOpen(false)}>Save</Button>
      </>}>
      <p className="ac-GalleryB-prose">Saving keeps the current draft and publishes nothing.</p>
    </Dialog>
  </>
}

function DangerConfirm() {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  return <>
    <Button variant="danger" onClick={() => { setTyped(''); setOpen(true) }}>Delete workspace</Button>
    <Dialog open={open} onOpenChange={setOpen} title="Delete workspace"
      description="This removes every page, release and token in the workspace."
      footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Keep workspace</Button>
        <Button variant="danger" disabled={typed !== 'acme'} onClick={() => setOpen(false)}>Delete permanently</Button>
      </>}>
      <Field label="Type acme to confirm" description="The name of the workspace you are deleting.">
        <TextInput value={typed} onChange={event => setTyped(event.currentTarget.value)} />
      </Field>
    </Dialog>
  </>
}

function BusyConfirm() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(request.current), [])
  function publish() {
    setBusy(true)
    request.current = setTimeout(() => { setBusy(false); setOpen(false) }, 1500)
  }
  return <>
    <Button onClick={() => setOpen(true)}>Publish release</Button>
    <Dialog open={open} onOpenChange={setOpen} busy={busy} title="Publish release 0.4.3"
      description="The registry snapshot is immutable once it is published."
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="primary" loading={busy} loadingLabel="Publishing" onClick={publish}>Publish</Button>
      </>}>
      {busy
        ? <LoadingState inline label="Publishing the release" />
        : <p className="ac-GalleryB-prose">Escape, the backdrop and the close control all wait until the request settles.</p>}
    </Dialog>
  </>
}

function NestedDialog() {
  const [open, setOpen] = useState(false)
  const [nested, setNested] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Open nested layers</Button>
    <Dialog open={open} onOpenChange={setOpen} title="Release settings"
      description="Escape closes only the layer on top."
      footer={<Button onClick={() => setOpen(false)}>Done</Button>}>
      <Button variant="ghost" onClick={() => setNested(true)}>Discard draft</Button>
      <Dialog open={nested} onOpenChange={setNested} title="Discard draft"
        description="The draft is not recoverable."
        footer={<Button variant="danger" onClick={() => setNested(false)}>Discard</Button>} />
    </Dialog>
  </>
}

function LongDialog() {
  const [open, setOpen] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Read the release history</Button>
    <Dialog open={open} onOpenChange={setOpen} title="Release history"
      description="The body scrolls inside the panel while the header and footer stay in place."
      footer={<Button onClick={() => setOpen(false)}>Close history</Button>}>
      <JobTable caption="Published releases" rows={history} />
    </Dialog>
  </>
}

export function DialogGallery() {
  return <>
    <ShowcaseSection title="Confirmation variants"
      description="Every variant names itself, describes the consequence and keeps its dismissal controls in the footer.">
      <ShowcaseStage id="fe.dialog-gallery-confirm" title="Dialog confirmations" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={3}>
          <GalleryCell label="standard" hint="A reversible action with a cancel path.">
            <StandardConfirm />
          </GalleryCell>
          <GalleryCell label="danger" hint="The destructive button stays disabled until the name is typed.">
            <DangerConfirm />
          </GalleryCell>
          <GalleryCell label="busy" hint="Dismissal waits for the request to settle.">
            <BusyConfirm />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Nesting and content length"
      description="A nested dialog is a layer of its own, and a long body scrolls without moving the footer.">
      <ShowcaseStage id="fe.dialog-gallery-nesting" title="Dialog nesting" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label="nested" hint="Escape returns to the control that opened the inner layer.">
            <NestedDialog />
          </GalleryCell>
          <GalleryCell label="long body" hint="The panel scrolls; the header and footer stay put.">
            <LongDialog />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Drawer */

function EdgeDrawer({ side }: { side: 'left' | 'right' | 'bottom' }) {
  const [open, setOpen] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Review from the {side}</Button>
    <Drawer open={open} side={side} onOpenChange={setOpen} title="Review changed files"
      description="Inspect file changes before approving this release."
      footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Request changes</Button>
        <Button variant="primary" onClick={() => setOpen(false)}>Approve release</Button>
      </>}>
      <JobTable caption="Files in this release" rows={history} />
    </Drawer>
  </>
}

function BusyDrawer() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(request.current), [])
  function save() {
    setBusy(true)
    request.current = setTimeout(() => { setBusy(false); setOpen(false) }, 1500)
  }
  return <>
    <Button onClick={() => setOpen(true)}>Edit release notes</Button>
    <Drawer open={open} side="right" onOpenChange={setOpen} busy={busy} title="Edit release notes"
      description="The sheet will not close while the notes are being written."
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="primary" loading={busy} loadingLabel="Saving" onClick={save}>Save notes</Button>
      </>}>
      <Field label="Summary" description="One sentence shown at the top of the release.">
        <TextInput defaultValue="Component pages move to the shared gallery layout." />
      </Field>
      {busy && <LoadingState inline label="Saving the notes" />}
    </Drawer>
  </>
}

function DrawerWithDialog() {
  const [open, setOpen] = useState(false)
  const [nested, setNested] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Open the review sheet</Button>
    <Drawer open={open} side="right" onOpenChange={setOpen} title="Review changed files"
      description="A dialog opened from the sheet is a layer above it."
      footer={<Button onClick={() => setOpen(false)}>Close review</Button>}>
      <Button variant="ghost" onClick={() => setNested(true)}>Discard review</Button>
      <Dialog open={nested} onOpenChange={setNested} title="Discard review"
        description="The comments written in this sheet are lost."
        footer={<Button variant="danger" onClick={() => setNested(false)}>Discard</Button>} />
    </Drawer>
  </>
}

export function DrawerGallery() {
  return <>
    <ShowcaseSection title="Edge and width"
      description="Side drawers have a width limit. The bottom drawer spans the available width.">
      <ShowcaseStage id="fe.drawer-gallery-edge" title="Drawer edges" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label='side="right"' hint="The default edge.">
            <EdgeDrawer side="right" />
          </GalleryCell>
          <GalleryCell label='side="left"' hint="The mirrored edge.">
            <EdgeDrawer side="left" />
          </GalleryCell>
          <GalleryCell label='side="bottom"' hint="Full width, single height.">
            <EdgeDrawer side="bottom" />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Long content, busy state and nesting"
      description="The body scrolls inside the sheet, dismissal can wait for a request, and a dialog can sit above the sheet.">
      <ShowcaseStage id="fe.drawer-gallery-content" title="Drawer content" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label="busy" hint="Escape, the backdrop and the close control all wait.">
            <BusyDrawer />
          </GalleryCell>
          <GalleryCell label="nested dialog" hint="Escape returns to the sheet, then to the page.">
            <DrawerWithDialog />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Popover */

function PlacementPopover({ placement }: { placement: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Popover placement={placement} aria-label="Placement preview" trigger={<Button>{placement}</Button>}>
      <p className="ac-GalleryB-prose">Anchored to the {placement} edge of its trigger.</p>
    </Popover>
  )
}

function CheckboxPopover() {
  const [values, setValues] = useState({ failing: true, mine: false, skipped: false })
  return (
    <Popover placement="bottom" aria-label="Check filters" trigger={<Button>Filter checks</Button>}>
      <div className="ac-GalleryB-stack">
        <Checkbox label="Only failing checks" checked={values.failing}
          onCheckedChange={next => setValues({ ...values, failing: next })} />
        <Checkbox label="Only checks I triggered" checked={values.mine}
          onCheckedChange={next => setValues({ ...values, mine: next })} />
        <Checkbox label="Include skipped checks" checked={values.skipped}
          onCheckedChange={next => setValues({ ...values, skipped: next })} />
      </div>
    </Popover>
  )
}

function FormPopover() {
  const [branch, setBranch] = useState('main')
  return (
    <Popover placement="bottom" aria-label="Run settings" trigger={<Button>Run settings</Button>}>
      <div className="ac-GalleryB-stack">
        <Field label="Branch" description="The pipeline runs on this branch.">
          <Select value={branch} onChange={event => setBranch(event.currentTarget.value)}>
            <option value="main">main</option>
            <option value="release/0.4.3">release/0.4.3</option>
          </Select>
        </Field>
        <Field label="Note" description="Shown on the run summary.">
          <TextInput placeholder="Optional note" />
        </Field>
        <Button variant="primary">Queue run</Button>
      </div>
    </Popover>
  )
}

function SummaryPopover() {
  return (
    <Popover placement="right" aria-label="Release summary" trigger={<Button>Release summary</Button>}>
      <div className="ac-GalleryB-stack">
        <Badge tone="info">Draft</Badge>
        <p className="ac-GalleryB-prose">Three pages change and one check is near its budget.</p>
        <Button variant="ghost">Open the full diff</Button>
      </div>
    </Popover>
  )
}

function ControlledPopover() {
  const [open, setOpen] = useState(false)
  return (
    <div className="ac-GalleryB-row">
      <div className="ac-ButtonGroup" role="group" aria-label="Panel state">
        <Button aria-pressed={open} onClick={() => setOpen(true)}>Open</Button>
        <Button aria-pressed={!open} onClick={() => setOpen(false)}>Close</Button>
      </div>
      <Popover open={open} onOpenChange={setOpen} placement="bottom" trigger={<Button>Filters</Button>}>
        <p className="ac-GalleryB-prose">The panel follows the state the page owns.</p>
      </Popover>
    </div>
  )
}

export function PopoverGallery() {
  return <>
    <ShowcaseSection title="Placement"
      description="Each panel is anchored to one edge of its trigger and follows it while the page scrolls.">
      <ShowcaseStage id="fe.popover-gallery-placement" title="Popover placement" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={4}>
          {(['top', 'bottom', 'left', 'right'] as const).map(placement => (
            <GalleryCell key={placement} label={'placement="' + placement + '"'} hint="Open the trigger.">
              <PlacementPopover placement={placement} />
            </GalleryCell>
          ))}
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Panel content and control"
      description="A panel holds real controls, so it stays open while the reader works inside it.">
      <ShowcaseStage id="fe.popover-gallery-content" title="Popover content" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label="checkbox group" hint="Interacting inside keeps the panel open.">
            <CheckboxPopover />
          </GalleryCell>
          <GalleryCell label="short form" hint="Fields and controls from the same package.">
            <FormPopover />
          </GalleryCell>
          <GalleryCell label="read-only summary" hint="A panel that only reports.">
            <SummaryPopover />
          </GalleryCell>
          <GalleryCell label="controlled" hint="open and onOpenChange with a second control.">
            <ControlledPopover />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Tooltip */

function PlacementTooltip({ placement }: { placement: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip content={'Anchored to the ' + placement + ' edge'} placement={placement}>
      <Button>{placement}</Button>
    </Tooltip>
  )
}

export function TooltipGallery() {
  return <>
    <ShowcaseSection title="Placement"
      description="A hint appears on hover or on keyboard focus, so hover a trigger or Tab into the cell.">
      <ShowcaseStage id="fe.tooltip-gallery-placement" title="Tooltip placement" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={4}>
          {(['top', 'bottom', 'left', 'right'] as const).map(placement => (
            <GalleryCell key={placement} label={'placement="' + placement + '"'} hint="Hover or focus the trigger.">
              <PlacementTooltip placement={placement} />
            </GalleryCell>
          ))}
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Delay and trigger kind"
      description="The hint never replaces the accessible name of its trigger, and the delay only applies to hover.">
      <ShowcaseStage id="fe.tooltip-gallery-delay" title="Tooltip delay" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={3}>
          <GalleryCell label="delayMs=350" hint="The default hover delay.">
            <Tooltip content="Keyboard shortcut: Ctrl + P" placement="bottom">
              <Button>Print</Button>
            </Tooltip>
          </GalleryCell>
          <GalleryCell label="delayMs=0" hint="The hint follows the pointer at once.">
            <Tooltip content="Opens the release notes" delayMs={0} placement="bottom">
              <Button variant="ghost">Release notes</Button>
            </Tooltip>
          </GalleryCell>
          <GalleryCell label="icon trigger" hint="The icon button keeps its own name.">
            <Tooltip content="Copy a link to this page" placement="bottom">
              <IconButton aria-label="Copy link" icon={<LinkIcon />} />
            </Tooltip>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ Toast */

function TonePush({ tone, message, label, variant = 'secondary' }: {
  tone: Tone
  message: string
  label: string
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
}) {
  const { push } = useToast()
  return <Button variant={variant} onClick={() => push({ message, tone })}>{label}</Button>
}

function PinnedPush() {
  const { push } = useToast()
  return (
    <Button variant="ghost" leadingIcon={<PinIcon />}
      onClick={() => push({ message: 'Review request stays until you dismiss it.', tone: 'neutral', durationMs: 0 })}>
      Pin a review request
    </Button>
  )
}

function DismissById() {
  const { push, dismiss } = useToast()
  const last = useRef<string>(undefined)
  return (
    <div className="ac-GalleryB-row">
      <Button onClick={() => { last.current = push({ message: 'Export queued for 12 files.', tone: 'info' }) }}>
        Queue export
      </Button>
      <Button variant="ghost" disabled={!last.current} onClick={() => { if (last.current) dismiss(last.current) }}>
        Dismiss the last one
      </Button>
    </div>
  )
}

export function ToastGallery() {
  return (
    <ToastProvider durationMs={4500}>
      <ShowcaseSection title="Tones"
        description="Each tone combines a uniform hairline semantic border, a subtle status indicator dot, and a tinted surface; the danger tone is announced assertively.">
        <ShowcaseStage id="fe.toast-gallery-tones" title="Toast tones" playground={false}
          layout="wide" align="start" canvas="plain" minHeight="sm">
          <ComponentGallery columns={2}>
            <GalleryCell label='tone="info"' hint="Progress that does not need an answer.">
              <TonePush tone="info" message="Export queued for 12 files." label="Queue export" />
            </GalleryCell>
            <GalleryCell label='tone="success"' hint="A completed action.">
              <TonePush tone="success" message="Draft saved." label="Save draft" variant="primary" />
            </GalleryCell>
            <GalleryCell label='tone="warning"' hint="Something the reader should look at.">
              <TonePush tone="warning" message="Bundle is at 92% of its budget." label="Check bundle budget" />
            </GalleryCell>
            <GalleryCell label='tone="danger"' hint="Announced in the assertive lane.">
              <TonePush tone="danger" message="Draft deleted permanently." label="Delete draft" variant="danger" />
            </GalleryCell>
          </ComponentGallery>
        </ShowcaseStage>
      </ShowcaseSection>

      <ShowcaseSection title="Lifetime and dismissal"
        description="Every notification owns its identifier and its deadline, so one can be dismissed without touching the others.">
        <ShowcaseStage id="fe.toast-gallery-lifetime" title="Toast lifetime" playground={false}
          layout="wide" align="start" canvas="plain" minHeight="sm">
          <ComponentGallery columns={2}>
            <GalleryCell label="durationMs=0" hint="The notification stays until it is dismissed.">
              <PinnedPush />
            </GalleryCell>
            <GalleryCell label="dismiss by id" hint="The identifier returned by push removes one notification.">
              <DismissById />
            </GalleryCell>
          </ComponentGallery>
        </ShowcaseStage>
      </ShowcaseSection>
      <ToastViewport aria-label="Gallery notifications" />
    </ToastProvider>
  )
}

/* ------------------------------------------------------------------ Overlay */

function ScopedLayer({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss({ open: true, layerRef: ref, onDismiss: close })
  return <Portal><div className="ac-GalleryB-backdrop">
    <div className="ac-GalleryB-panel" ref={ref} role="dialog" aria-modal="true" aria-label="Scoped panel">
      <FocusScope>
        <p className="ac-GalleryB-panelTitle">Light and compact</p>
        <p className="ac-GalleryB-prose">The portal copies the theme and the density of the section it was opened from.</p>
        <Button onClick={close}>Close panel</Button>
      </FocusScope>
    </div>
  </div></Portal>
}

function ScopedCell() {
  const [open, setOpen] = useState(false)
  return (
    <section className="ac-GalleryB-scope" data-theme="light" data-density="compact">
      <p className="ac-GalleryB-note">This section pins the light theme and the compact density.</p>
      <Button onClick={() => setOpen(true)}>Open the scoped panel</Button>
      {open && <LayerStack><ScopedLayer close={() => setOpen(false)} /></LayerStack>}
    </section>
  )
}

function InnerLayer({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss({ open: true, layerRef: ref, onDismiss: close })
  return <Portal><div className="ac-GalleryB-backdrop">
    <div className="ac-GalleryB-panel" ref={ref} role="dialog" aria-modal="true" aria-label="Second layer">
      <FocusScope>
        <p className="ac-GalleryB-panelTitle">Second layer</p>
        <p className="ac-GalleryB-prose">Escape closes this layer and returns focus to the control that opened it.</p>
        <Button onClick={close}>Back to the first layer</Button>
      </FocusScope>
    </div>
  </div></Portal>
}

function OuterLayer({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [inner, setInner] = useState(false)
  useDismiss({ open: true, layerRef: ref, onDismiss: close })
  return <Portal><div className="ac-GalleryB-backdrop">
    <div className="ac-GalleryB-panel" ref={ref} role="dialog" aria-modal="true" aria-label="First layer">
      <FocusScope>
        <p className="ac-GalleryB-panelTitle">First layer</p>
        <p className="ac-GalleryB-prose">A second layer stacks above this one without changing its z-index.</p>
        <Button variant="ghost" onClick={() => setInner(true)}>Open the second layer</Button>
        <Button onClick={close}>Close the first layer</Button>
      </FocusScope>
      {inner && <LayerStack><InnerLayer close={() => setInner(false)} /></LayerStack>}
    </div>
  </div></Portal>
}

function NestedCell() {
  const [open, setOpen] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Open the first layer</Button>
    {open && <LayerStack><OuterLayer close={() => setOpen(false)} /></LayerStack>}
  </>
}

function ReasonLayer({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [reason, setReason] = useState('')
  useDismiss({
    open: true,
    layerRef: ref,
    onDismiss: next => {
      setReason(next)
      if (next === 'escape') close()
    },
  })
  return <Portal><div className="ac-GalleryB-backdrop">
    <div className="ac-GalleryB-panel" ref={ref} role="dialog" aria-modal="true" aria-label="Dismiss reasons">
      <FocusScope>
        <p className="ac-GalleryB-panelTitle">Dismiss reasons</p>
        <p className="ac-GalleryB-prose">
          Press outside the panel to see the reason; only Escape closes this layer.
        </p>
        <p className="ac-GalleryB-note">{reason ? 'Last reason: ' + reason : 'No dismissal yet.'}</p>
        <Button onClick={close}>Close</Button>
      </FocusScope>
    </div>
  </div></Portal>
}

function ReasonCell() {
  const [open, setOpen] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Open the reason layer</Button>
    {open && <LayerStack><ReasonLayer close={() => setOpen(false)} /></LayerStack>}
  </>
}

export function OverlayGallery() {
  return <>
    <ShowcaseSection title="Scoped theme and density"
      description="A portal mounted outside its subtree still inherits the theme and the density of the place it was opened from.">
      <ShowcaseStage id="fe.overlay-gallery-scope" title="Overlay scope" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={2}>
          <GalleryCell label="data-theme + data-density" hint="The panel keeps the scope of this section.">
            <ScopedCell />
          </GalleryCell>
          <GalleryCell label="dismiss reasons" hint="onDismiss reports escape or outside.">
            <ReasonCell />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>

    <ShowcaseSection title="Nested layers and focus"
      description="Each layer sits inside the stack of the one that opened it, and focus returns one level at a time.">
      <ShowcaseStage id="fe.overlay-gallery-nesting" title="Overlay nesting" playground={false}
        layout="wide" align="start" canvas="plain" minHeight="sm">
        <ComponentGallery columns={1}>
          <GalleryCell label="two layers" hint="Escape closes the top layer, then the one below it.">
            <NestedCell />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ registry */

export const batchBGalleries: Record<string, ComponentType> = {
  'fe.tabs': TabsGallery,
  'fe.disclosure': DisclosureGallery,
  'fe.table': TableGallery,
  'fe.dialog': DialogGallery,
  'fe.drawer': DrawerGallery,
  'fe.popover': PopoverGallery,
  'fe.tooltip': TooltipGallery,
  'fe.toast': ToastGallery,
  'fe.overlay': OverlayGallery,
}
