'use client'

import { ResizableSplit } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/workspace/styles.css'
import './example.css'

const files = [
  { path: 'src/split/widths.ts', delta: '+6 −2' },
  { path: 'src/split/widths.test.ts', delta: '+18' },
  { path: 'src/split/handle.tsx', delta: '−3' },
]

const diff = [
  '  const container = input.container',
  '- const spare = container.width - input.minCenter',
  '+ // The first render runs before the observer reports a width.',
  '+ if (!Number.isFinite(container.width) || container.width <= 0) {',
  '+   return configuredWidths(input)',
  '+ }',
  '+ const spare = container.width - input.minCenter',
]

export default function App() {
  return (
    <ResizableSplit
      className="ac-SplitExample"
      left={<nav tabIndex={0} aria-label="Contents" className="ac-SplitExample-pane">
        <h2>Contents</h2>
        <ul>{files.map(file => <li key={file.path}><span>{file.path}</span><span className="ac-SplitExample-meta">{file.delta}</span></li>)}</ul>
      </nav>}
      leftConfig={{ defaultWidth: 240, minWidth: 48, maxWidth: 360 }}
      right={<section tabIndex={0} aria-label="Notes" className="ac-SplitExample-pane">
        <h2>Notes</h2>
        <p>Keep the configured widths until the container reports one, then re-measure on the next frame.</p>
        <p>The test covers a container that has not been measured yet.</p>
      </section>}
      rightConfig={{ defaultWidth: 280, minWidth: 48, maxWidth: 480 }}
      labels={{ leftHandle: 'Resize contents', rightHandle: 'Resize notes' }}
      minCenterWidth={156}
      persistKey="code-review"
    >
      <article className="ac-SplitExample-pane">
        <h2>Guard the first measurement in widths.ts</h2>
        <p>Build #1282 failed on the unit suite: the split rendered before the observer reported a width, so the first call passed undefined.</p>
        <pre className="ac-SplitExample-diff" tabIndex={0}><code>{diff.join('\n')}</code></pre>
        <p>Use either separator to make more room for the diff.</p>
      </article>
    </ResizableSplit>
  )
}
