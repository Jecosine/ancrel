import { createReadStream } from 'node:fs'
import { readdir, readlink } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'

const markers = ['/Users/', 'rule-studio', 'rule_studio_', 'jws/']
const metadataMarkers = markers.filter(marker => marker !== 'rule-studio')
const overlap = Math.max(...markers.map(marker => marker.length)) - 1
const projectRoot = fileURLToPath(new URL('../../../', import.meta.url))

async function fileMarker(file, forbidden) {
  const source = createReadStream(file)
  const stream = /\.(?:tgz|gz)$/i.test(file) ? source.pipe(createGunzip()) : source
  if (stream !== source) source.on('error', error => stream.destroy(error))
  let tail = ''
  try {
    for await (const chunk of stream) {
      const window = tail + chunk.toString('latin1')
      const match = forbidden.find(marker => window.includes(marker))
      if (match) return match
      tail = window.slice(-overlap)
    }
  } finally {
    source.destroy()
  }
}

export async function scan(root = projectRoot) {
  const findings = []
  async function walk(dir, artifact, optional = false) {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) }
    catch (error) { if (optional && error.code === 'ENOENT') return; throw error }
    for (const entry of entries) {
      const file = join(dir, entry.name)
      const path = relative(root, file).replaceAll('\\', '/')
      if (entry.isDirectory()) {
        if (artifact || entry.name !== 'node_modules') await walk(file, artifact || entry.name === 'dist')
      } else if (artifact) {
        const forbidden = path.startsWith('.release/') && !path.startsWith('.release/tarballs/') ? metadataMarkers : markers
        let marker = forbidden.find(marker => path.includes(marker))
        if (!marker && entry.isFile()) marker = await fileMarker(file, forbidden)
        if (!marker && entry.isSymbolicLink()) {
          const target = await readlink(file)
          marker = forbidden.find(marker => target.includes(marker))
        }
        if (marker) findings.push({ ruleId: 'ac/no-source-leak', path, marker })
      }
    }
  }
  await walk(join(root, 'packages'), false, true)
  await walk(join(root, 'tooling/cli/dist'), true, true)
  await walk(join(root, '.release'), true, true)
  return findings
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = await scan(process.argv[2])
  for (const finding of findings) console.error(JSON.stringify(finding))
  process.exitCode = findings.length ? 1 : 0
}
