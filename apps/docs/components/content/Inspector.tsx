import { getItem, type NavPage } from '@/lib/release'
import { getDocument } from '@/lib/source'
import { release, releaseHref } from '@/lib/paths'
import { CopyImport, Stability } from './ReferenceControls'

export function Inspector({ page }: { page: NavPage }) {
  const item = page.itemId ? getItem(page.itemId) : undefined
  const doc = getDocument(page)
  const api = item?.layer === 'frontend' ? item.api : undefined
  const symbols = api && ('symbol' in api ? [api.symbol] : api.symbols)
  const code = api && (symbols?.length === 1 ? 'import { ' + symbols[0] + " } from '" + api.importPath + "'"
    : "import * as api from '" + api.importPath + "'")
  return <>
    <dl><dt>Release</dt><dd>v{release}</dd>
      {item ? <><dt>Owner</dt><dd>{item.owner}</dd><dt>Stability</dt><dd><Stability value={item.stability} /></dd>
        <dt>Package</dt><dd><code>{item.package.name}@{item.package.version}</code></dd>
        {item.layer === 'backend' && <><dt>Language</dt><dd>{item.language}</dd>
          <dt>Ecosystem</dt><dd>{item.package.ecosystem}</dd>
          <dt>Entrypoint</dt><dd><code>{item.api.entrypoint}</code></dd>
          <dt>Contract Ref</dt><dd><a href={releaseHref(item.api.contractRef)}>{item.api.contractRef}</a></dd></>}
        <dt>Provenance</dt><dd>{item.provenance.mode} · {item.provenance.origin}</dd>
        {item.provenance.mode === 'extracted' && <><dt>Source path</dt><dd><code>{item.provenance.path}</code></dd>
          <dt>Commit</dt><dd><code>{item.provenance.commit}</code></dd></>}</> : <>
        <dt>Source</dt><dd><code>{page.source}</code></dd>
        {doc.status && <><dt>Status</dt><dd>{doc.status}</dd></>}</>}
    </dl>
    {item?.layer === 'backend' && <section><h3>Run from the repository root</h3>
      <CopyImport label="Copy commands" code={['uv sync --locked --project packages/backend/python',
        item.kind === 'service-template' ? 'uv run --project packages/backend/python ancrel-prompt-studio serve' : item.examples[0].command].join('\n')} /></section>}
    {code && <section><h3>Public import</h3><CopyImport code={code} /></section>}
    <section className="ac-docs-release-files"><h3>Release files</h3><ul>
      <li><a href={releaseHref(page.raw)}>Raw Markdown ↗</a></li>
      <li><a href={releaseHref(item ? 'registry/' + item.id + '.json' : 'registry.json')}>Registry JSON ↗</a></li>
      {api && <li><a href={releaseHref(api.typeRef)}>Type declaration ↗</a></li>}
    </ul></section>
  </>
}
