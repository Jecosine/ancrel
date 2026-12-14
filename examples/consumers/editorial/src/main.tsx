import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CodeBlock, SplitButton, Step, Steps } from '@ancrel/ui'
import { DomainBar, MetadataStrip, PageOutline, WorkspaceShell } from '@ancrel/workspace'
import { ShowcaseStage } from '@ancrel/workspace/showcase'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './guide.css'

const sections = [{ id: 'setup', title: 'Install' }, { id: 'review', title: 'Run checks' }]

function Guide() {
  const main = useRef<HTMLElement>(null)
  const [result, setResult] = useState('Ready')
  return <WorkspaceShell preset="editorial" mainRef={main}
    domainBar={<DomainBar brand="Atlas" aria-label="Project" activeId="guide"
      items={[{ id: 'guide', label: 'Release guide', href: '#setup' }]} />}
    outline={<PageOutline items={sections} scrollRoot={main} />}
    inlineProperties={<MetadataStrip items={[{ id: 'branch', label: 'Branch', value: 'main' }]} />}>
    <article>
      <h2 id="setup">Install</h2>
      <Steps layout="split">
        <Step title="Restore dependencies" aside={<CodeBlock code="pnpm install --frozen-lockfile" />}>
          Install the pinned dependencies before running checks.
        </Step>
      </Steps>
      <h2 id="review">Run checks</h2>
      <ShowcaseStage code="pnpm test" language="sh" showThemeControl showDensityControl>
        <SplitButton onClick={() => setResult('Tests queued')} menuLabel="Other checks"
          items={[{ id: 'lint', label: 'Lint', onSelect: () => setResult('Lint queued') }]}>Test</SplitButton>
        <output>{result}</output>
      </ShowcaseStage>
    </article>
  </WorkspaceShell>
}

createRoot(document.getElementById('root')!).render(<Guide />)
