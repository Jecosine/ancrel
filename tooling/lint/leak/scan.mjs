import { execFileSync, spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { lstat, readFile, readdir, readlink } from 'node:fs/promises'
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
  const sourceRoots = new Set([
    'packages/backend/python/rsi-evolution',
    'packages/backend/python/rsi-solver-starter',
    'packages/backend/python/research-workflow',
  ])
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
  for (const example of ['be.rsi-evolution', 'be.rsi-solver-starter', 'be.research-workflow']) {
    await walk(join(root, 'examples', example), false, true, true)
  }
  await walk(join(root, 'tooling/cli/dist'), true, true)
  await walk(join(root, '.release'), true, true)
  return findings
}

// Normalize separators and URL bytes before matching, retaining original
// source offsets. A bare prefix in a guard is not a home directory.
function machinePaths(line) {
  const offsets = []
  const decoded = line.replace(/%[0-9a-f]{2}/gi, (byte, index) => {
    offsets.push(index - 2 * offsets.length)
    return String.fromCharCode(parseInt(byte.slice(1), 16))
  })
  // Linux home is case-sensitive. Home/End is a common key combination.
  const paths = /(?:file:[/\\]+(?:localhost[/\\]+)?(?:[a-zA-Z]:[/\\]+)?|(?:[a-zA-Z]:)?[/\\]+)(?:[Uu][Ss][Ee][Rr][Ss]|home|[Vv]olumes)[/\\]+(?=[\p{L}\p{N}._\x80-\xff-])/gu
  const columns = []
  let encoded = 0
  for (const match of decoded.matchAll(paths)) {
    while (offsets[encoded] < match.index) encoded++
    columns.push(match.index + 2 * encoded + 1)
  }
  return columns
}

const productMarkers = markers.filter(marker => marker !== '/Users/')
export async function scanGit(root, staged = false) {
  const git = (...args) => execFileSync('git', args, {
    cwd: root, maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  })
  root = git('rev-parse', '--show-toplevel').toString().trimEnd()
  const names = staged ? git('diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z') : git('ls-files', '-z')
  const findings = []
  for (const path of names.toString().split('\0').filter(Boolean)) {
    const hidden = machinePaths('/' + path).length > 0
    const report = (line, column, ruleId) => findings.push({ path: hidden ? '[redacted]' : path, line, column, ruleId })
    if (hidden) report(1, 1, 'ac/no-machine-path')
    const file = join(root, path)
    // Index symlink blobs contain the target itself. Never dereference a
    // worktree link or substitute worktree bytes for a staged revision.
    let bytes
    if (staged) bytes = git('cat-file', 'blob', ':' + path)
    else {
      const stat = await lstat(file)
      if (stat.isSymbolicLink()) bytes = await readlink(file, { encoding: 'buffer' })
      else if (stat.isFile()) bytes = await readFile(file)
      else continue
    }
    // UTF-16 files can contain NUL bytes while still carrying readable paths.
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8'
    if (encoding === 'utf8' && bytes.includes(0)) continue
    const product = /^(?:packages|examples|apps\/docs|content)\//.test(path) &&
      !/(?:^|\/)(?:tests?|__tests__|e2e)\/|\.(?:test|spec)\./.test(path)
    const forbidden = path.startsWith('content/') ? productMarkers.filter(m => m !== 'rule-studio') : productMarkers
    // Process complete lines, even when the prefix spans read boundaries.
    const lines = bytes.toString(encoding).split('\n')
    for (const [index, line] of lines.entries()) {
      for (const column of machinePaths(line)) report(index + 1, column, 'ac/no-machine-path')
      const marker = findMarker(normalizeLicense(line), product ? forbidden : [])
      if (marker) {
        const offset = marker === 'secret signature'
          ? secrets.map(pattern => line.search(pattern)).find(n => n >= 0)
          : line.toLowerCase().indexOf(marker.toLowerCase())
        report(index + 1, offset + 1, 'ac/no-source-leak')
      }
    }
  }
  return findings
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, root] = process.argv.slice(2)
  if (mode === '--tracked' || mode === '--staged') {
    const findings = await scanGit(root ?? process.cwd(), mode === '--staged').catch(() => {
      console.error('[repository]:1:1 ac/scan-failed')
      process.exitCode = 1
      return []
    })
    for (const { path, line, column, ruleId } of findings) console.error(path + ':' + line + ':' + column + ' ' + ruleId)
    if (findings.length) process.exitCode = 1
  } else {
    if (mode?.startsWith('--')) throw new Error('Expected --tracked, --staged or a directory')
    const findings = await scan(mode)
    for (const finding of findings) console.error(JSON.stringify(finding))
    process.exitCode = findings.length ? 1 : 0
  }
}
