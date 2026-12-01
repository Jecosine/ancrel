import { mkdir, writeFile } from 'node:fs/promises'
import config from '../next.config.mjs'

if (config.output !== 'export') throw new Error('The Ancrel docs site requires static export')
await mkdir('out', { recursive: true })
await writeFile('out/index.html', `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Ancrel documentation</title>
<main><h1>Ancrel</h1><p>The documentation site is scheduled for milestone M3.</p></main>
</html>
`)
console.log('M0 documentation stub written to out/index.html')
