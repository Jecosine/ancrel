'use client'

/**
 * Batch C galleries.
 *
 * Eight client-side galleries, one per catalog item this batch owns. Each page imports
 * nothing: the MDX places `<Gallery item="fe.<id>" />` and the host resolves the id
 * through `batchCGalleries`.
 *
 * Every specimen renders on the shared stage, so it follows the stage theme and density
 * and never sets its own colour or pixel size.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type CompositionEvent, type KeyboardEvent } from 'react'
import {
  Button, Checkbox, ErrorCard, Field, Progress, SafeImage, Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow, TextInput,
} from '@ancrel/ui'
import { MathExpr, validateLatex } from '@ancrel/math'
import { ChatComposer } from '@ancrel/workspace'
import { SimpleMarkdown } from '@ancrel/workspace/markdown'
import { SimpleMarkdownWithMath } from '@ancrel/workspace/markdown/math'
import { UnifiedDiffBlock, computeClientFileDiffs } from '@ancrel/workspace/diff'
import { formatSendShortcutDisplay } from '@ancrel/workspace/keyboard'
import { subscribe, type SseFrame } from '@ancrel/client-core'
import '@ancrel/math/styles.css'
import { ComponentGallery, GalleryCell, ShowcaseSection, ShowcaseStage, StateRow } from '../stage'
import './batch-c.css'

/* ------------------------------------------------------------------ progress */

const PROGRESS_STEPS = [
  { label: 'value=0 max=8', hint: 'Nothing uploaded yet; the bar still reports its range.', value: 0, max: 8 },
  { label: 'value=3 max=8', hint: 'The label and the value share one unit: pages.', value: 3, max: 8 },
  { label: 'value=19 max=25', hint: 'A different max keeps the percentage honest.', value: 19, max: 25 },
  { label: 'value=8 max=8', hint: 'Clamped at the maximum; no overshoot.', value: 8, max: 8 },
]

function ProgressDeterminate() {
  return <ShowcaseSection title="Determinate progress"
    description="A known amount of work. The value and the maximum are counted in the same unit, and the percentage beside the label is derived from them.">
    <ShowcaseStage id="fe.progress-determinate" title="Determinate values" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={2}>
        {PROGRESS_STEPS.map(step => <GalleryCell key={step.label} label={step.label} hint={step.hint}>
          <div className="ac-BatchC-stack">
            <Progress label="Pages uploaded" value={step.value} max={step.max} />
            <span className="ac-BatchC-numeric">{step.value} / {step.max} pages</span>
          </div>
        </GalleryCell>)}
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function ProgressUnknown() {
  return <ShowcaseSection title="Unknown progress"
    description="While the amount finished is unknown the label stays, the percentage is withheld and the bar drops aria-valuenow, so a reader is never told a number the application does not have.">
    <ShowcaseStage id="fe.progress-unknown" title="Unknown amount" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={2}>
        <GalleryCell label="value omitted" hint="The default when a request has no measurable progress.">
          <Progress label="Waiting for the worker" />
        </GalleryCell>
        <GalleryCell label="indeterminate" hint="Explicit, for a task whose total is not known yet.">
          <Progress label="Indexing the workspace" indeterminate />
        </GalleryCell>
        <GalleryCell label="value=Infinity" hint="A non-finite value is treated as unknown, not as zero.">
          <Progress label="Reconciling" value={Number.POSITIVE_INFINITY} max={10} />
        </GalleryCell>
        <GalleryCell label="max=0" hint="An unusable maximum falls back to 100 instead of dividing by zero.">
          <Progress label="Restoring" value={38} max={0} />
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function ProgressStates() {
  return <ShowcaseSection title="Label, range and focus"
    description="The same bar read three ways: the visible label, the accessible range, and the focus ring a keyboard reader gets when the bar itself takes focus.">
    <ShowcaseStage id="fe.progress-states" title="State matrix" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <StateRow label="known" hint="value=38 max=100">
        <Progress label="Pages reviewed" value={38} max={100} />
      </StateRow>
      <StateRow label="unknown" hint="value omitted">
        <Progress label="Pages reviewed" />
      </StateRow>
      <StateRow label="focus" hint={'data-state="focus"'}>
        <Progress label="Pages reviewed" value={76} max={100} />
      </StateRow>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function ProgressGallery() {
  return <>
    <ProgressDeterminate />
    <ProgressUnknown />
    <ProgressStates />
  </>
}

/* ---------------------------------------------------------------- error-card */

const ERROR_TONES = [
  {
    tone: 'info' as const,
    title: 'Export queued',
    code: 'I_QUEUED',
    detail: 'The report will be ready in about two minutes. You can keep working.',
    hint: 'A notice, announced politely. It keeps the info tone instead of borrowing danger.',
  },
  {
    tone: 'warning' as const,
    title: 'Document title already in use',
    code: 'E_DUPLICATE',
    detail: 'Choose another title to save a separate copy.',
    hint: 'Something the reader can still fix. Announced assertively.',
  },
  {
    tone: 'danger' as const,
    title: 'The upload could not be stored',
    code: 'E_STORAGE',
    detail: 'The file was not saved. Try again, or pick another destination.',
    hint: 'The operation failed. Announced assertively.',
  },
]

function ErrorCardTones() {
  return <ShowcaseSection title="Three tones, one shape"
    description="The tone carries the severity; the title states the problem. Only danger and warning interrupt with an alert role, so an informational notice does not compete with a real failure.">
    <ShowcaseStage id="fe.error-card-tones" title="Tone comparison" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={1}>
        {ERROR_TONES.map(entry => <GalleryCell key={entry.tone} label={'tone="' + entry.tone + '"'} hint={entry.hint}>
          <div className="ac-BatchC-fill">
            <ErrorCard tone={entry.tone} title={entry.title} code={entry.code} detail={entry.detail} />
          </div>
        </GalleryCell>)}
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function ErrorCardRetry() {
  const [attempt, setAttempt] = useState(0)
  const recovered = attempt >= 2
  return <ShowcaseSection title="Retry and repair"
    description="Actions are supplied by the caller and are the ones the reader can actually take here. A retry counts its attempts; a repair opens the field that has to change.">
    <ShowcaseStage id="fe.error-card-actions" title="Caller-supplied actions" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={2}>
        <GalleryCell label="retry" hint="The action repeats the failed request; the count is visible.">
          <div className="ac-BatchC-fill">
            {recovered
              ? <ErrorCard tone="success" title="The upload is stored" detail={'Attempt ' + attempt + ' succeeded.'} />
              : <ErrorCard tone="danger" title="The upload could not be stored" code="E_STORAGE"
                  detail={'The file was not saved. Attempt ' + (attempt + 1) + ' of 2.'}
                  actions={<Button onClick={() => setAttempt(current => current + 1)}>Retry upload</Button>} />}
          </div>
        </GalleryCell>
        <GalleryCell label="repair" hint="The action opens the one field the reader has to change.">
          <div className="ac-BatchC-fill">
            <ErrorCard tone="warning" title="Document title already in use" code="E_DUPLICATE"
              detail="Choose another title to save a separate copy."
              actions={<Button onClick={() => setAttempt(0)}>Rename document</Button>} />
            <div className="ac-BatchC-stack">
              <Field label="Document title" description="A title no other document already uses.">
                <TextInput defaultValue="Untitled" />
              </Field>
            </div>
          </div>
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function ErrorCardContent() {
  return <ShowcaseSection title="What the card carries"
    description="A title is required. A code, a detail and actions are optional: a card that only needs to be read omits the action row rather than offering a button that does nothing.">
    <ShowcaseStage id="fe.error-card-content" title="Optional parts" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <StateRow label="title only" hint="the minimum">
        <ErrorCard tone="danger" title="The export failed" />
      </StateRow>
      <StateRow label="title + code" hint="for a reader who has to quote it">
        <ErrorCard tone="danger" title="The export failed" code="E_EXPORT" />
      </StateRow>
      <StateRow label="title + detail" hint="what the reader can do next">
        <ErrorCard tone="warning" title="The export is partial" detail="Three of nine sections were skipped." />
      </StateRow>
      <StateRow label="focus" hint={'data-state="focus"'}>
        <ErrorCard tone="info" title="Export queued" detail="The report will be ready in about two minutes." />
      </StateRow>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function ErrorCardGallery() {
  return <>
    <ErrorCardTones />
    <ErrorCardRetry />
    <ErrorCardContent />
  </>
}

/* ---------------------------------------------------------------- safe-image */

const picture = (viewBox: string, body: string) =>
  'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox + '">' + body + '</svg>')

const LANDSCAPE = picture('0 0 160 90',
  '<rect width="160" height="90" fill="#1d2433"/><path d="M0 90 58 28l30 40 22-26 50 48z" fill="#7c6bb0"/>')
const SQUARE = picture('0 0 96 96',
  '<rect width="96" height="96" fill="#1d2433"/><circle cx="48" cy="48" r="30" fill="#7c6bb0"/>')
const PORTRAIT = picture('0 0 72 128',
  '<rect width="72" height="128" fill="#1d2433"/><path d="M0 128 36 40l36 88z" fill="#7c6bb0"/>')
const BROKEN = 'data:image/svg+xml,%3Csvg'

function SafeImageLoading() {
  return <ShowcaseSection title="Loading and failing"
    description="The image decodes asynchronously and loads lazily by default. A failed source is replaced by an accessible placeholder that keeps the alternative text; an absent source goes straight to the placeholder.">
    <ShowcaseStage id="fe.safe-image-loading" title="Load, fail, retry" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={3}>
        <GalleryCell label="loaded" hint="The alternative text names the picture, not the file.">
          <SafeImage src={LANDSCAPE} alt="Mountain silhouette at dusk" width={160} height={90} />
        </GalleryCell>
        <GalleryCell label="load failed" hint="The placeholder keeps the name and adds an outline.">
          <SafeImage src={BROKEN} alt="Mountain silhouette at dusk" width={160} height={90} />
        </GalleryCell>
        <GalleryCell label="no source" hint="An absent source never shows a broken image.">
          <SafeImage alt="Mountain silhouette at dusk" width={160} height={90} />
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function SafeImageFallback() {
  const [source, setSource] = useState(LANDSCAPE)
  const failed = source === BROKEN
  return <ShowcaseSection title="Fallbacks and recovery"
    description="A caller can replace the placeholder, and a new source is attempted even when the previous one failed — the view is never remounted to recover.">
    <ShowcaseStage id="fe.safe-image-fallback" title="Custom fallback and retry" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={2}>
        <GalleryCell label="custom fallback" hint="Descriptive and non-interactive.">
          <div className="ac-BatchC-stack">
            <SafeImage src={BROKEN} alt="Mountain silhouette at dusk" width={160} height={90}
              fallback={<span className="ac-BatchC-caption">Preview unavailable</span>} />
            <span className="ac-BatchC-caption">The custom fallback replaces the outline, not the name.</span>
          </div>
        </GalleryCell>
        <GalleryCell label="retry on a new source" hint="Swapping the address recovers without a remount.">
          <div className="ac-BatchC-stack">
            <SafeImage src={source} alt="Mountain silhouette at dusk" width={160} height={90} />
            <Button size="sm" onClick={() => setSource(failed ? LANDSCAPE : BROKEN)}>
              {failed ? 'Restore the original source' : 'Point at a missing source'}
            </Button>
          </div>
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

const LONG_ALT = 'A wide panorama of a mountain range at dusk, with the nearest ridge in shadow, a pale band of cloud above the valley and a single lit window in a hut on the lower slope'

function SafeImageFraming() {
  return <ShowcaseSection title="Ratios and long descriptions"
    description="The frame decides the crop; the component keeps the intrinsic ratio. A long alternative text stays readable without stretching the cell it sits in.">
    <ShowcaseStage id="fe.safe-image-framing" title="Aspect ratios" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={3}>
        <GalleryCell label="16:9 cover" hint="Fills the frame and crops the overflow.">
          <div className="ac-BatchC-frame">
            <SafeImage className="ac-BatchC-cover" src={LANDSCAPE} alt="Mountain silhouette at dusk" />
          </div>
        </GalleryCell>
        <GalleryCell label="1:1 cover" hint="The same rule on a square source.">
          <div className="ac-BatchC-frame">
            <SafeImage className="ac-BatchC-cover" src={SQUARE} alt="A full moon over the ridge" />
          </div>
        </GalleryCell>
        <GalleryCell label="9:16 contain" hint="Nothing is cropped; the letterbox is the frame's.">
          <div className="ac-BatchC-frame">
            <SafeImage className="ac-BatchC-contain" src={PORTRAIT} alt="A single peak in portrait" />
          </div>
        </GalleryCell>
        <GalleryCell label="long alt, truncated" hint="Clamped to two lines in the placeholder.">
          <div className="ac-BatchC-frame">
            <SafeImage className="ac-BatchC-clamp" src={BROKEN} alt={LONG_ALT} />
          </div>
        </GalleryCell>
        <GalleryCell label="decorative" hint={'alt="" hides the placeholder from assistive technology.'}>
          <div className="ac-BatchC-frame">
            <SafeImage src={BROKEN} alt="" />
          </div>
        </GalleryCell>
        <GalleryCell label="eager" hint={'loading="eager" for an above-the-fold image.'}>
          <div className="ac-BatchC-frame">
            <SafeImage src={LANDSCAPE} alt="Mountain silhouette at dusk" loading="eager" width={160} height={90} />
          </div>
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function SafeImageGallery() {
  return <>
    <SafeImageLoading />
    <SafeImageFallback />
    <SafeImageFraming />
  </>
}

/* ---------------------------------------------------------------------- math */

const INTEGRAL = String.raw`\int_0^1 x^2\,dx = \tfrac{1}{3}`
const QUADRATIC = String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`
const MATRIX = String.raw`\begin{pmatrix} a & b \\ c & d \end{pmatrix}`
const R_MACROS = { R: String.raw`\mathbb{R}` }
const UNCLOSED = 'Result: $\\frac{1}'
const CLOSED = 'Result: $\\frac{1}{3}$'
const INVALID = String.raw`\frac{1}{`
const PROSE = [
  'The area under $x^2$ on $[0, 1]$ is $\\tfrac{1}{3}$.',
  '',
  '$$\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}$$',
  '',
  'A price such as $5 and a lone dollar sign stay text.',
].join('\n')

function MathForms() {
  return <ShowcaseSection title="Inline, display and boxed"
    description="An expression is passed without its dollar delimiters. Inline formulas sit in the sentence, a display formula takes its own line and can be focused and scrolled, and bare removes the frame when the formula already sits inside a bordered card.">
    <ShowcaseStage id="fe.math-forms" title="Presentation" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={2}>
        <GalleryCell label="inline" hint="Inside a sentence, no delimiters in source.">
          <p className="ac-BatchC-fill">Integrate <MathExpr source="x^2" /> over the unit interval.</p>
        </GalleryCell>
        <GalleryCell label="display" hint="Its own line; focusable and horizontally scrollable.">
          <div className="ac-BatchC-scroll"><MathExpr source={QUADRATIC} display /></div>
        </GalleryCell>
        <GalleryCell label="display + bare" hint="No frame, for a formula already inside a card.">
          <div className="ac-BatchC-scroll"><MathExpr source={INTEGRAL} display bare /></div>
        </GalleryCell>
        <GalleryCell label="ariaLabel" hint="An explicit reading when the visual form is not enough.">
          <div className="ac-BatchC-scroll">
            <MathExpr source={INTEGRAL} display ariaLabel="The integral of x squared from zero to one equals one third" />
          </div>
        </GalleryCell>
        <GalleryCell label="matrix" hint="A wide expression scrolls instead of wrapping.">
          <div className="ac-BatchC-scroll"><MathExpr source={MATRIX} display /></div>
        </GalleryCell>
        <GalleryCell label="macros" hint="A caller-supplied macro dictionary.">
          <div className="ac-BatchC-scroll"><MathExpr source={String.raw`\R`} display macros={R_MACROS} /></div>
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function MathStreaming() {
  const [streaming, setStreaming] = useState(true)
  const source = streaming ? UNCLOSED : CLOSED
  const validation = validateLatex(streaming ? String.raw`\frac{1}` : String.raw`\frac{1}{3}`)
  return <ShowcaseSection title="Streaming and unclosed formulas"
    description="While a reply is still arriving an unclosed delimiter stays readable as text, and an incomplete expression falls back to its source. The finished update renders the formula and validates it.">
    <ShowcaseStage id="fe.math-streaming" title="Streamed update" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <div className="ac-BatchC-stack">
        <SimpleMarkdownWithMath source={source} streaming={streaming}
          renderMath={(tex, { display }) => <MathExpr source={tex} display={display} />} />
        <div className="ac-BatchC-row">
          <Button size="sm" onClick={() => setStreaming(current => !current)}>
            {streaming ? 'Complete the streamed expression' : 'Replay the stream'}
          </Button>
          <span className="ac-BatchC-numeric">
            {validation.valid ? 'Valid expression' : 'Waiting for denominator'}
          </span>
        </div>
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function MathValidation() {
  const invalid = useMemo(() => validateLatex(INVALID), [])
  const strict = useMemo(() => validateLatex(String.raw`\htmlData{ac-symbol=radius}{r}`, { strict: true }), [])
  return <ShowcaseSection title="Checking an expression before publishing"
    description="validateLatex reports valid and diagnostics. A content test can reject an unfinished formula before it reaches a reader, and strict mode applies the standard KaTeX rules.">
    <ShowcaseStage id="fe.math-validation" title="Validation feedback" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <div className="ac-BatchC-stack">
        <pre className="ac-BatchC-source">{INVALID}</pre>
        <Table aria-label="Validation diagnostics">
          <TableHeader><TableRow>
            <TableHead>Source</TableHead><TableHead>Result</TableHead><TableHead>Diagnostic</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            <TableRow>
              <TableCell mono>{INVALID}</TableCell>
              <TableCell>{invalid.valid ? 'Valid expression' : 'Invalid expression'}</TableCell>
              <TableCell>{invalid.diagnostics[0]?.message ?? '—'}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell mono>{String.raw`\htmlData{ac-symbol=radius}{r}`}</TableCell>
              <TableCell>{strict.valid ? 'Valid expression' : 'Invalid expression'}</TableCell>
              <TableCell>{strict.diagnostics[0]?.message ?? '—'}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <div className="ac-BatchC-row">
          <MathExpr source={INVALID} fallback="error" />
        </div>
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function MathProse() {
  return <ShowcaseSection title="Formulas inside Markdown"
    description="SimpleMarkdownWithMath takes the accumulated source and a renderMath callback. A dollar sign in a price, an escaped dollar sign and code spans stay text.">
    <ShowcaseStage id="fe.math-prose" title="Mixed prose" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <div className="ac-BatchC-pair">
        <pre className="ac-BatchC-source">{PROSE}</pre>
        <SimpleMarkdownWithMath source={PROSE}
          renderMath={(tex, { display }) => <MathExpr source={tex} display={display} />} />
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function MathGallery() {
  return <>
    <MathForms />
    <MathStreaming />
    <MathValidation />
    <MathProse />
  </>
}

/* ----------------------------------------------------------------------- ime */

type KeyLog = { id: number; event: string; composing: string; keyCode: string; outcome: string }

function ImeComposer() {
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState('')
  const [log, setLog] = useState<KeyLog[]>([])
  const nextId = useRef(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)

  const append = useCallback((entry: Omit<KeyLog, 'id'>) => {
    nextId.current += 1
    setLog(current => [{ ...entry, id: nextId.current }, ...current].slice(0, 6))
  }, [])

  const send = useCallback((value: string) => {
    setSent(value)
    // The composer submitted, so the newest Enter row is the one that went through.
    setLog(current => {
      const index = current.findIndex(entry => entry.event === 'keydown Enter')
      if (index < 0) return current
      const next = [...current]
      next[index] = { ...next[index], outcome: 'Draft sent' }
      return next
    })
  }, [])

  const onKeyDownCapture = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter') return
    const active = composing.current || event.nativeEvent.isComposing
    append({
      event: 'keydown Enter',
      composing: active ? 'true' : 'false',
      keyCode: String(event.keyCode),
      outcome: active ? 'Withheld' : event.shiftKey ? 'Newline' : 'Withheld',
    })
  }, [append])

  const onCompositionStartCapture = useCallback(() => {
    composing.current = true
    append({ event: 'compositionstart', composing: 'true', keyCode: '—', outcome: 'Candidate list open' })
  }, [append])

  const onCompositionEndCapture = useCallback(() => {
    composing.current = false
    append({ event: 'compositionend', composing: 'false', keyCode: '—', outcome: 'Candidate committed' })
  }, [append])

  const simulate = useCallback((kind: 'composing' | 'ordinary') => {
    const node = field.current
    if (!node) return
    node.focus()
    if (kind === 'composing') {
      node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }))
      node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      return
    }
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  }, [])

  return <ShowcaseSection title="Composing Enter versus an ordinary Enter"
    description="An input method uses Enter to accept a candidate. The hook withholds that keystroke — including the one some engines deliver just after the composition ends — and only an ordinary Enter submits.">
    <ShowcaseStage id="fe.ime-composer" title="Composition-aware composer" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <div className="ac-BatchC-composer">
        <div onKeyDownCapture={onKeyDownCapture} onCompositionStartCapture={onCompositionStartCapture}
          onCompositionEndCapture={onCompositionEndCapture}>
          <ChatComposer ref={field} label="Message" value={draft} onValueChange={setDraft} onSend={send}
            sendLabel={'Send ' + formatSendShortcutDisplay('enter')}
            placeholder="Type a draft, then try both Enter keys" />
        </div>
        <div className="ac-BatchC-row">
          <Button size="sm" onClick={() => simulate('composing')}>Send a composing Enter</Button>
          <Button size="sm" onClick={() => simulate('ordinary')}>Send an ordinary Enter</Button>
        </div>
        <div className="ac-BatchC-row">
          <span className="ac-BatchC-caption">Last sent message</span>
          <span className="ac-BatchC-numeric">{sent || '—'}</span>
        </div>
        <Table aria-label="Keyboard event log">
          <TableHeader><TableRow>
            <TableHead>Event</TableHead><TableHead>isComposing</TableHead>
            <TableHead numeric>keyCode</TableHead><TableHead>Outcome</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {log.length === 0
              ? <TableRow><TableCell colSpan={4}>No keystrokes yet.</TableCell></TableRow>
              : log.map(entry => <TableRow key={entry.id}>
                  <TableCell mono>{entry.event}</TableCell>
                  <TableCell mono>{entry.composing}</TableCell>
                  <TableCell numeric mono>{entry.keyCode}</TableCell>
                  <TableCell>{entry.outcome}</TableCell>
                </TableRow>)}
          </TableBody>
        </Table>
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function ImeRules() {
  return <ShowcaseSection title="What each keystroke does"
    description="shouldSubmit reads the wrapper and native composition flags, the legacy 229 code and the Process key. The shortcut mode decides which modifier combination sends.">
    <ShowcaseStage id="fe.ime-rules" title="Keystroke matrix" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <StateRow label="ordinary Enter" hint="mode=enter">
        <span className="ac-BatchC-numeric">submits</span>
      </StateRow>
      <StateRow label="composing Enter" hint="isComposing or keyCode 229">
        <span className="ac-BatchC-numeric">withheld</span>
      </StateRow>
      <StateRow label="Shift+Enter" hint="always available">
        <span className="ac-BatchC-numeric">newline</span>
      </StateRow>
      <StateRow label="mode=mod-enter" hint="Command+Enter on Apple platforms, Ctrl+Enter elsewhere">
        <span className="ac-BatchC-numeric">{formatSendShortcutDisplay('mod-enter', { isMac: false })}</span>
      </StateRow>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function ImeGallery() {
  return <>
    <ImeComposer />
    <ImeRules />
  </>
}

/* --------------------------------------------------------------- client-core */

type Attempt = { attempt: number; after: string; lastEventId: string; wait: number; outcome: string }

const FEED_CHUNKS = ['Chunk one', 'Chunk two']

function feedFetch(attempt: number): typeof globalThis.fetch {
  return async () => {
    if (attempt === 1) throw new TypeError('Failed to fetch')
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        if (attempt === 2) {
          controller.enqueue(encoder.encode('id: 7\nevent: message\ndata: ' + FEED_CHUNKS[0] + '\n\n'))
          controller.close()
          return
        }
        controller.enqueue(encoder.encode('id: 8\nevent: message\ndata: ' + FEED_CHUNKS[1] + '\n\n'))
        controller.enqueue(encoder.encode('event: done\ndata: complete\n\n'))
        controller.close()
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  }
}

function FeedResume() {
  const [run, setRun] = useState(0)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [frames, setFrames] = useState<SseFrame[]>([])
  const [phase, setPhase] = useState<'running' | 'complete' | 'failed'>('running')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    let attempt = 0
    let previous = Date.now()
    const rows: Attempt[] = []

    const record = (after: string, lastEventId: string, outcome: string) => {
      const now = Date.now()
      rows.push({ attempt, after, lastEventId, wait: now - previous, outcome })
      previous = now
      if (!cancelled) setAttempts([...rows])
    }

    const fetchImpl: typeof globalThis.fetch = async (input, init) => {
      attempt += 1
      const url = new URL(String(input), 'https://example.test/api/')
      const headers = new Headers(init?.headers)
      const after = url.searchParams.get('after') ?? '—'
      const lastEventId = headers.get('Last-Event-ID') ?? '—'
      try {
        const response = await feedFetch(attempt)(input, init)
        record(after, lastEventId, attempt === 2 ? 'Stream ended before a completion frame' : 'Stream delivered')
        return response
      } catch (error) {
        record(after, lastEventId, error instanceof Error ? error.message : String(error))
        throw error
      }
    }

    setAttempts([])
    setFrames([])
    setPhase('running')
    setMessage('')

    void (async () => {
      try {
        for await (const frame of subscribe({
          url: 'updates',
          client: { baseUrl: 'https://example.test/api/', fetch: fetchImpl },
          cursor: '6',
          commitCursor: 'on-id',
          onUnexpectedEof: 'reconnect',
          backoff: { initialMs: 200, factor: 2, maxMs: 800 },
          isTerminal: frame => frame.event === 'done',
          signal: controller.signal,
        })) {
          if (cancelled) return
          setFrames(current => [...current, frame])
        }
        if (!cancelled) setPhase('complete')
      } catch (error) {
        if (cancelled) return
        setPhase('failed')
        setMessage(error instanceof Error ? error.message : String(error))
      }
    })()

    return () => { cancelled = true; controller.abort() }
  }, [run])

  return <ShowcaseSection title="Resume a feed from its cursor"
    description="The first connection is refused and the second drops mid-stream. Each failure backs off, and the next connection carries the last committed cursor in both the after parameter and the Last-Event-ID header.">
    <ShowcaseStage id="fe.client-core-feed" title="Reconnect and backoff" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <div className="ac-BatchC-stack">
        <Progress label="Frames received" value={frames.filter(frame => frame.event === 'message').length}
          max={FEED_CHUNKS.length} />
        <div className="ac-BatchC-row">
          <Button size="sm" onClick={() => setRun(current => current + 1)}>Run again</Button>
          <span className="ac-BatchC-numeric">
            {phase === 'complete' ? 'Feed complete' : phase === 'failed' ? 'Feed failed: ' + message : 'Connecting'}
          </span>
        </div>
        <Table aria-label="Connection attempts">
          <TableHeader><TableRow>
            <TableHead numeric>Attempt</TableHead><TableHead>after</TableHead><TableHead>Last-Event-ID</TableHead>
            <TableHead numeric>Wait (ms)</TableHead><TableHead>Outcome</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {attempts.length === 0
              ? <TableRow><TableCell colSpan={5}>Starting the first connection.</TableCell></TableRow>
              : attempts.map(row => <TableRow key={row.attempt}>
                  <TableCell numeric mono>{row.attempt}</TableCell>
                  <TableCell mono>{row.after}</TableCell>
                  <TableCell mono>{row.lastEventId}</TableCell>
                  <TableCell numeric mono>{row.wait}</TableCell>
                  <TableCell>{row.outcome}</TableCell>
                </TableRow>)}
          </TableBody>
        </Table>
        <Table aria-label="Dispatched frames">
          <TableHeader><TableRow>
            <TableHead>Event</TableHead><TableHead>id</TableHead><TableHead>data</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {frames.length === 0
              ? <TableRow><TableCell colSpan={3}>No frame dispatched yet.</TableCell></TableRow>
              : frames.map((frame, index) => <TableRow key={index}>
                  <TableCell mono>{frame.event ?? 'message'}</TableCell>
                  <TableCell mono>{frame.id ?? '—'}</TableCell>
                  <TableCell mono>{frame.data}</TableCell>
                </TableRow>)}
          </TableBody>
        </Table>
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function FeedPolicies() {
  return <ShowcaseSection title="Policies the caller chooses"
    description="The transport does not decide what a terminal frame is, when a cursor is committed, or what an unexpected end of stream means. Those three answers belong to the application.">
    <ShowcaseStage id="fe.client-core-policies" title="Cursor and end-of-stream policy" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <StateRow label="commitCursor" hint="on-id or on-dispatch">
        <span className="ac-BatchC-caption">on-id commits as soon as a complete id line arrives; on-dispatch waits for the whole frame.</span>
      </StateRow>
      <StateRow label="onUnexpectedEof" hint="close, reconnect or error">
        <span className="ac-BatchC-caption">error throws an HttpError with code UNEXPECTED_EOF and the response status.</span>
      </StateRow>
      <StateRow label="isTerminal" hint="an application-specific predicate">
        <span className="ac-BatchC-caption">The predicate sees every dispatched frame; the terminal frame is the final value.</span>
      </StateRow>
      <StateRow label="backoff" hint="1200 ms, ×1.8, capped at 10000 ms">
        <span className="ac-BatchC-caption">A successful connection resets the delay; jitter defaults to zero.</span>
      </StateRow>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function ClientCoreGallery() {
  return <>
    <FeedResume />
    <FeedPolicies />
  </>
}

/* ------------------------------------------------------------ simple-markdown */

const MARKDOWN_SOURCE = [
  '## Release notes',
  '',
  '> The parser renders React nodes, so HTML in the source stays visible as text.',
  '',
  '- [x] Ship the [overview](#overview)',
  '- [ ] Publish the [changelog](https://example.com/changelog)',
  '- [ ] Drop the [tracking pixel](javascript:alert(1))',
  '',
  '```ts',
  'const reviewed = 1 + 2',
  '```',
  '',
  '| Chapter | Note |',
  '| --- | --- |',
  '| One | Read pages 1 \\| 2 |',
  '| Two | `code | span` |',
  '',
  'An *emphasised* word and a ~~retracted~~ one.',
].join('\n')

const PENDING_SOURCE = MARKDOWN_SOURCE + '\n| Three | Still arriving |'

function MarkdownBlocks() {
  return <ShowcaseSection title="Blocks and inline marks"
    description="Headings, quotes, nested lists, task labels, fenced code and tables render as React elements. A backslash escapes a literal pipe in a cell, and pipes inside a code span stay together.">
    <ShowcaseStage id="fe.simple-markdown-blocks" title="Rendered source" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <div id="overview" className="ac-BatchC-pair">
        <pre className="ac-BatchC-source">{MARKDOWN_SOURCE}</pre>
        <SimpleMarkdown source={MARKDOWN_SOURCE} />
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function MarkdownStreaming() {
  const [streaming, setStreaming] = useState(true)
  return <ShowcaseSection title="Streaming and a pending table"
    description="Pass the accumulated source on every update. A trailing table stays readable as plain text until a blank line or a following block closes it.">
    <ShowcaseStage id="fe.simple-markdown-streaming" title="Streamed update" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <div className="ac-BatchC-stack">
        <div className="ac-BatchC-row">
          <Button size="sm" onClick={() => setStreaming(current => !current)}>
            {streaming ? 'Finish stream' : 'Replay stream'}
          </Button>
          <span className="ac-BatchC-numeric">{streaming ? 'streaming' : 'complete'}</span>
        </div>
        <SimpleMarkdown source={PENDING_SOURCE} streaming={streaming} />
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

const LINKS = [
  { href: 'https://example.com/changelog', label: 'External page', outcome: 'Opens with opener isolation' },
  { href: '/docs/start/vite-tailwind-v3/', label: 'Relative path', outcome: 'Accepted' },
  { href: '#overview', label: 'Fragment', outcome: 'Accepted' },
  { href: 'mailto:team@example.com', label: 'Mail address', outcome: 'Accepted' },
  { href: 'javascript:alert(1)', label: 'Script scheme', outcome: 'Label kept, destination dropped' },
  { href: '//example.com/pixel', label: 'Protocol-relative', outcome: 'Label kept, destination dropped' },
]

function MarkdownLinks() {
  const [source, setSource] = useState(LINKS[0].href)
  const current = LINKS.find(entry => entry.href === source) ?? LINKS[0]
  return <ShowcaseSection title="Safe link destinations"
    description="sanitizeHref accepts HTTP, HTTPS, mail and relative references, including fragments. A rejected destination leaves the label as text, so a link can never smuggle a scheme into the page.">
    <ShowcaseStage id="fe.simple-markdown-links" title="Destination filter" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <div className="ac-BatchC-stack">
        <div className="ac-BatchC-row">
          {LINKS.map(entry => <Button key={entry.href} size="sm" variant={entry.href === source ? 'primary' : 'secondary'}
            onClick={() => setSource(entry.href)}>{entry.label}</Button>)}
        </div>
        <pre className="ac-BatchC-source">{'[' + current.label + '](' + current.href + ')'}</pre>
        <SimpleMarkdown source={'[' + current.label + '](' + current.href + ')'} />
        <span className="ac-BatchC-caption">{current.outcome}</span>
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function MarkdownScale() {
  return <ShowcaseSection title="Scales that stay inside the specimen"
    description="The rendered body reads the stage type scale, and the class only selects a scale. Nothing in a specimen reaches the surrounding article, so the page prose and the demo never disturb each other.">
    <ShowcaseStage id="fe.simple-markdown-scale" title="Body scales" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <ComponentGallery columns={3}>
        <GalleryCell label="ac-Markdown-md" hint="The default scale.">
          <SimpleMarkdown source={'## Heading\n\nBody text at the default scale.'} className="ac-Markdown-md" />
        </GalleryCell>
        <GalleryCell label="ac-Markdown-sm" hint="Smaller body text.">
          <SimpleMarkdown source={'## Heading\n\nBody text at the small scale.'} className="ac-Markdown-sm" />
        </GalleryCell>
        <GalleryCell label="ac-Markdown-compact" hint="A tighter line height and block spacing.">
          <SimpleMarkdown source={'## Heading\n\nBody text at the compact scale.'} className="ac-Markdown-compact" />
        </GalleryCell>
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function SimpleMarkdownGallery() {
  return <>
    <MarkdownBlocks />
    <MarkdownStreaming />
    <MarkdownLinks />
    <MarkdownScale />
  </>
}

/* --------------------------------------------------------- unified-diff-block */

const SERVER_DIFF = [
  '--- a/notes.txt',
  '+++ b/notes.txt',
  '@@ -1,4 +1,4 @@',
  ' Title',
  '-First edition',
  '+Second edition',
  ' Author',
  '@@ -8,3 +8,4 @@',
  ' Appendix',
  '+Errata sheet',
  ' Index',
].join('\n')

const LOCAL_FILES = computeClientFileDiffs(
  {
    'notes.txt': 'Title\nFirst edition\nAuthor\n',
    'summary.txt': 'Pages: 12\nChapters: 4\n',
    'removed.txt': 'Draft only\n',
  },
  {
    'notes.txt': 'Title\nWorking draft\nAuthor\n',
    'summary.txt': 'Pages: 14\nChapters: 4\n',
  },
)

function withoutContext(diff: string) {
  return diff.split('\n').filter(line => !line.startsWith(' ')).join('\n')
}

function DiffHunks() {
  const [compact, setCompact] = useState(false)
  const [context, setContext] = useState(true)
  const diff = context ? SERVER_DIFF : withoutContext(SERVER_DIFF)
  return <ShowcaseSection title="Hunks, gutters and change signs"
    description="Each hunk starts its own old and new line numbers. The left gutter advances on removals, the right on additions, and context advances both. The literal plus, minus and space prefixes stay readable when colour is unavailable.">
    <ShowcaseStage id="fe.unified-diff-block-hunks" title="Server patch" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <div className="ac-BatchC-stack">
        <div className="ac-BatchC-row">
          <Checkbox checked={compact} onCheckedChange={next => setCompact(next)} label="Compact" />
          <Checkbox checked={context} onCheckedChange={next => setContext(next)} label="Show context" />
        </div>
        <UnifiedDiffBlock narrowMode="files" label="Review by file" diff={diff}
          className={compact ? 'ac-BatchC-diffCompact' : undefined} />
      </div>
    </ShowcaseStage>
  </ShowcaseSection>
}

function DiffFiles() {
  return <ShowcaseSection title="Several files, one review"
    description="computeClientFileDiffs compares two maps of path to text and returns the changed paths in sorted order, each with a change kind and a bounded preview. A descriptive label keeps several regions apart on one page.">
    <ShowcaseStage id="fe.unified-diff-block-files" title="Local preview" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="md">
      <ComponentGallery columns={1}>
        {LOCAL_FILES.map(file => <GalleryCell key={file.path} label={file.path} hint={'kind="' + file.kind + '"'}>
          <div className="ac-BatchC-fill">
            <UnifiedDiffBlock label={'Local preview · ' + file.path} diff={file.diff} />
          </div>
        </GalleryCell>)}
      </ComponentGallery>
    </ShowcaseStage>
  </ShowcaseSection>
}

function DiffPresentation() {
  return <ShowcaseSection title="Reading the rows"
    description="The same patch read row by row: an addition, a removal, a context line and a hunk header. A region takes keyboard focus and scrolls horizontally instead of wrapping a long line.">
    <ShowcaseStage id="fe.unified-diff-block-rows" title="Row kinds" titleLevel={3} playground={false}
      layout="wide" align="start" canvas="plain" minHeight="sm">
      <StateRow label="add" hint="right gutter advances">
        <span className="ac-BatchC-numeric">+Second edition</span>
      </StateRow>
      <StateRow label="remove" hint="left gutter advances">
        <span className="ac-BatchC-numeric">-First edition</span>
      </StateRow>
      <StateRow label="context" hint="both gutters advance">
        <span className="ac-BatchC-numeric"> Title</span>
      </StateRow>
      <StateRow label="hunk" hint="restarts both gutters">
        <span className="ac-BatchC-numeric">@@ -1,4 +1,4 @@</span>
      </StateRow>
    </ShowcaseStage>
  </ShowcaseSection>
}

export function UnifiedDiffBlockGallery() {
  return <>
    <DiffHunks />
    <DiffFiles />
    <DiffPresentation />
  </>
}

/* ------------------------------------------------------------------- registry */

/** Every gallery this batch owns, keyed by the exact catalog item id. */
export const batchCGalleries: Record<string, ComponentType> = {
  'fe.progress': ProgressGallery,
  'fe.error-card': ErrorCardGallery,
  'fe.safe-image': SafeImageGallery,
  'fe.math': MathGallery,
  'fe.ime': ImeGallery,
  'fe.client-core': ClientCoreGallery,
  'fe.simple-markdown': SimpleMarkdownGallery,
  'fe.unified-diff-block': UnifiedDiffBlockGallery,
}
