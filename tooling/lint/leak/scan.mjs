import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { readFile, readdir, readlink } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'

const markers = ['/Users/', 'rule-studio', 'rule_studio_', 'jws/', 'reflux', 'infringement', 'trademark',
  'synthetic-sensitive-credential', 'synthetic-only-private-value', 'synthsecretmarker']
const secrets = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[a-zA-Z0-9]{20}|github_pat_[a-zA-Z0-9_]{24}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[a-zA-Z0-9_-]{24})/,
]
const projectRoot = fileURLToPath(new URL('../../../', import.meta.url))

// The MIT warranty disclaimer accompanies redistributed assets. Exempt its exact
// public wording while continuing to inspect the rest of each file or archive.
function normalizeLicense(text) {
  return text.replaceAll('FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT', 'MIT warranty disclaimer')
}

function findMarker(text, forbidden = markers) {
  const lower = text.toLowerCase()
  return forbidden.find(marker => lower.includes(marker.toLowerCase())) ??
    (secrets.some(pattern => pattern.test(text)) ? 'secret signature' : undefined)
}

async function scanStream(stream) {
  let tail = ''
  for await (const chunk of stream) {
    const window = normalizeLicense(tail + chunk.toString('latin1'))
    const marker = findMarker(window)
    if (marker) return marker
    tail = window.slice(-128)
  }
}

async function scanWheel(file) {
  // Inspect compressed member contents as well as their names without extracting files.
  const code = [
    'import shutil, sys, zipfile',
    'with zipfile.ZipFile(sys.argv[1]) as archive:',
    ' for member in archive.infolist():',
    '  sys.stdout.buffer.write(member.filename.encode() + b"\\x00")',
    '  with archive.open(member) as source: shutil.copyfileobj(source, sys.stdout.buffer)',
    '  sys.stdout.buffer.write(b"\\x00")',
  ].join('\n')
  const child = spawn('python3', ['-c', code, file], { stdio: ['ignore', 'pipe', 'inherit'] })
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  const marker = await scanStream(child.stdout)
  if (marker) child.kill()
  const status = await done
  if (!marker && status !== 0) throw new Error('Cannot read wheel: ' + file)
  return marker
}

async function fileMarker(file, path) {
  if (/\.whl$/i.test(file)) return scanWheel(file)
  const source = () => createReadStream(file)
  if (/\.(tgz|gz)$/i.test(file)) {
    const input = source()
    const gzip = createGunzip()
    input.on('error', error => gzip.destroy(error))
    try { return await scanStream(input.pipe(gzip)) }
    finally { input.destroy() }
  }
  // Published pages and registry records retain approved source attribution. The
  // four legacy frontend source citations also appear verbatim in ADR 0005.
  if (path.startsWith('.release/') && !/(?:^|\/)(?:tarballs|examples)\//.test(path)) {
    const text = (await readFile(file, 'latin1')).replace(
      /frontend\/src\/components\/reflux\/(?:RefluxFilterBar\.tsx|RefluxTable\.tsx|formatters\.tsx|useRefluxData\.ts)/g, '')
    return findMarker(normalizeLicense(text), markers.filter(marker => marker !== 'rule-studio'))
  }
  return scanStream(source())
}

export async function scan(root = projectRoot) {
  const findings = []
  const sourceRoots = new Set(['packages/backend/python/rsi-evolution', 'packages/backend/python/rsi-solver-starter'])
  async function walk(dir, artifact, optional = false, source = false) {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) }
    catch (error) { if (optional && error.code === 'ENOENT') return; throw error }
    for (const entry of entries) {
      const file = join(dir, entry.name)
      const path = relative(root, file).replaceAll('\\', '/')
      if (entry.isDirectory()) {
        if (artifact || !['node_modules', '.venv', '.mypy_cache', '.ruff_cache', '.pytest_cache', '__pycache__', '.packages'].includes(entry.name))
          await walk(file, artifact || entry.name === 'dist', false, source || sourceRoots.has(path))
      } else if (artifact || source || /^packages\/backend\/python\/[^/]+\/ancrel\.export\.json$/.test(path)) {
        let marker = findMarker(path)
        if (!marker && entry.isFile()) marker = await fileMarker(file, path)
        if (!marker && entry.isSymbolicLink()) marker = findMarker(await readlink(file))
        if (marker) findings.push({ ruleId: 'ac/no-source-leak', path, marker })
      }
    }
  }
  await walk(join(root, 'packages'), false, true)
  for (const example of ['be.rsi-evolution', 'be.rsi-solver-starter']) {
    await walk(join(root, 'examples', example), false, true, true)
  }
  await walk(join(root, 'tooling/cli/dist'), true, true)
  await walk(join(root, '.release'), true, true)
  return findings
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = await scan(process.argv[2])
  for (const finding of findings) console.error(JSON.stringify(finding))
  process.exitCode = findings.length ? 1 : 0
}
